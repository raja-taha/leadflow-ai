import "server-only";

import { getAIProvider } from "@/lib/ai";
import {
  buildEmailDraftPrompt,
  EMAIL_DRAFT_SYSTEM_PROMPT,
} from "@/lib/ai/prompts/email-draft";
import type { AIProvider } from "@/lib/ai/types";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AIUsageStatus,
  Database,
  EmailDraftObjective,
  EmailDraftTone,
} from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIUsageLogInput } from "@/types/qualification";
import type { EmailDraft } from "@/types/email-draft";
import { leadIdSchema } from "@/services/lead.validation";
import { getOrganizationProfile } from "@/services/organization-profile.service";
import { assertCanManageEmailDrafts } from "@/services/email-draft.authorization";
import {
  buildDraftSourceText,
  collectMissingInformationWarnings,
  emailDraftIdSchema,
  emailDraftOutputSchema,
  findInventedBusinessClaims,
  generateEmailDraftSchema,
  saveEmailDraftSchema,
} from "@/services/email-draft.validation";

const REQUEST_TIMEOUT_MS = 25_000;
const MAX_OUTPUT_TOKENS = 1_200;
const GENERATE_COOLDOWN_MS = 10_000;

type LeadRecord = {
  id: string;
  name: string;
  email: string;
  company: string | null;
  source: string | null;
  message: string | null;
};

function databaseError(message: string, event: string, error?: unknown): never {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code.slice(0, 24)
      : null;
  logger.error(code ? `${event}:${code}` : event);
  throw new AppError(message, "EMAIL_DRAFT_DATABASE_ERROR", 500);
}

function classifyProviderFailure(error: unknown): {
  code: string;
  usageStatus: AIUsageStatus;
  message: string;
} {
  const candidate =
    typeof error === "object" && error !== null
      ? (error as { name?: unknown; status?: unknown; code?: unknown })
      : {};
  const name = typeof candidate.name === "string" ? candidate.name : "";
  const code = typeof candidate.code === "string" ? candidate.code : "";

  if (candidate.status === 429 || code.toLowerCase().includes("rate_limit")) {
    return {
      code: "EMAIL_DRAFT_RATE_LIMITED",
      usageStatus: "rate_limited",
      message: "The AI provider is busy. Retry in a little while.",
    };
  }
  if (
    /timeout/i.test(name) ||
    code === "ETIMEDOUT" ||
    code === "ECONNABORTED"
  ) {
    return {
      code: "EMAIL_DRAFT_TIMED_OUT",
      usageStatus: "timed_out",
      message: "Email drafting timed out. Retry when ready.",
    };
  }
  return {
    code: "EMAIL_DRAFT_PROVIDER_ERROR",
    usageStatus: "failed",
    message: "The email draft could not be generated. Retry when ready.",
  };
}

async function recordUsage(
  supabase: SupabaseClient<Database>,
  usage: AIUsageLogInput,
): Promise<void> {
  const { error } = await supabase.from("ai_usage_logs").insert(usage);
  if (error) {
    logger.warn(
      error.code
        ? `email_draft.usage_log_write_failed:${error.code}`
        : "email_draft.usage_log_write_failed",
    );
  }
}

async function requireLead(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  leadId: string,
): Promise<LeadRecord> {
  const { data, error } = await supabase
    .from("leads")
    .select("id, name, email, company, source, message")
    .eq("organization_id", organizationId)
    .eq("id", leadId)
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not load the lead.",
      "email_draft.lead_lookup_failed",
      error,
    );
  }
  if (!data) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }
  return data;
}

async function requireDraft(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  draftId: string,
): Promise<EmailDraft> {
  const { data, error } = await supabase
    .from("email_drafts")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", draftId)
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not load the email draft.",
      "email_draft.lookup_failed",
      error,
    );
  }
  if (!data) {
    throw new AppError("Email draft not found.", "EMAIL_DRAFT_NOT_FOUND", 404);
  }
  if (data.status === "sent") {
    throw new AppError(
      "Sent emails cannot be changed in this workflow.",
      "EMAIL_DRAFT_SENT_LOCKED",
      409,
    );
  }
  return data;
}

async function listDraftsForLead(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  leadId: string,
): Promise<EmailDraft[]> {
  const { data, error } = await supabase
    .from("email_drafts")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (error) {
    databaseError(
      "Could not load email drafts.",
      "email_draft.list_failed",
      error,
    );
  }
  return data ?? [];
}

async function loadCompletedQualification(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  leadId: string,
): Promise<{
  summary: string | null;
  recommendedAction: string | null;
  missingInformation: string[];
} | null> {
  const { data, error } = await supabase
    .from("lead_qualifications")
    .select("status, summary, recommended_action, missing_information")
    .eq("organization_id", organizationId)
    .eq("lead_id", leadId)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not load the lead qualification.",
      "email_draft.qualification_lookup_failed",
      error,
    );
  }
  if (!data) {
    return null;
  }
  return {
    summary: data.summary,
    recommendedAction: data.recommended_action,
    missingInformation: data.missing_information ?? [],
  };
}

function uniqueNotes(values: string[]): string[] {
  return [
    ...new Set(values.map((value) => value.trim()).filter(Boolean)),
  ].slice(0, 12);
}

async function generateDraftContent(input: {
  lead: LeadRecord;
  tone: EmailDraftTone;
  objective: EmailDraftObjective;
}): Promise<{
  output: ReturnType<typeof emailDraftOutputSchema.parse>;
  completion: {
    provider: string;
    model: string;
    inputTokens: number | null;
    outputTokens: number | null;
  };
  warnings: string[];
}> {
  const context = await getOrganizationContext();
  const profile = await getOrganizationProfile();
  const supabase = await createSupabaseServerClient();
  const qualification = await loadCompletedQualification(
    supabase,
    context.organizationId,
    input.lead.id,
  );
  const profileFacts = {
    businessName: profile.businessName,
    businessDescription: profile.businessDescription,
    websiteUrl: profile.websiteUrl,
    servicesOffered: profile.servicesOffered,
    targetAudience: profile.targetAudience,
    emailSignature: profile.emailSignature,
  };
  const warnings = collectMissingInformationWarnings({
    lead: input.lead,
    profile: profileFacts,
    qualification,
  });

  let provider: AIProvider;
  try {
    provider = getAIProvider();
  } catch {
    logger.error("email_draft.provider_configuration_failed");
    throw new AppError(
      "The AI provider is not configured.",
      "EMAIL_DRAFT_PROVIDER_ERROR",
      500,
    );
  }

  let completion;
  try {
    completion = await provider.generateText({
      systemPrompt: EMAIL_DRAFT_SYSTEM_PROMPT,
      userPrompt: buildEmailDraftPrompt({
        workspaceName: context.organizationName,
        lead: input.lead,
        qualification,
        agencyProfile: profileFacts,
        tone: input.tone,
        objective: input.objective,
        missingInformationWarnings: warnings,
      }),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      responseFormat: "json",
      timeoutMs: REQUEST_TIMEOUT_MS,
    });
  } catch (error) {
    const failure = classifyProviderFailure(error);
    logger.error(`email_draft.provider_request_failed:${failure.code}`);
    await recordUsage(supabase, {
      organization_id: context.organizationId,
      lead_id: input.lead.id,
      provider: provider.name,
      model: provider.model,
      input_tokens: null,
      output_tokens: null,
      status: failure.usageStatus,
    });
    throw new AppError(failure.message, failure.code, 502);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(completion.text);
  } catch {
    parsedJson = null;
  }
  const parsedOutput = emailDraftOutputSchema.safeParse(parsedJson);
  const inventedClaims = parsedOutput.success
    ? findInventedBusinessClaims(
        parsedOutput.data,
        buildDraftSourceText({
          lead: input.lead,
          profile: profileFacts,
          qualificationSummary: qualification?.summary ?? null,
          recommendedAction: qualification?.recommendedAction ?? null,
          workspaceName: context.organizationName,
        }),
      )
    : [];

  if (!parsedOutput.success || inventedClaims.length > 0) {
    logger.warn("email_draft.output_validation_failed");
    await recordUsage(supabase, {
      organization_id: context.organizationId,
      lead_id: input.lead.id,
      provider: completion.provider,
      model: completion.model,
      input_tokens: completion.inputTokens,
      output_tokens: completion.outputTokens,
      status: "invalid_output",
    });
    throw new AppError(
      inventedClaims.length > 0
        ? "The draft included details that were not supplied. Generate it again."
        : "The draft returned an unusable result. Generate it again.",
      "EMAIL_DRAFT_INVALID_OUTPUT",
      502,
    );
  }

  if (
    parsedOutput.data.tone !== input.tone ||
    parsedOutput.data.objective !== input.objective
  ) {
    await recordUsage(supabase, {
      organization_id: context.organizationId,
      lead_id: input.lead.id,
      provider: completion.provider,
      model: completion.model,
      input_tokens: completion.inputTokens,
      output_tokens: completion.outputTokens,
      status: "invalid_output",
    });
    throw new AppError(
      "The draft did not match the requested tone or objective. Generate it again.",
      "EMAIL_DRAFT_INVALID_OUTPUT",
      502,
    );
  }

  await recordUsage(supabase, {
    organization_id: context.organizationId,
    lead_id: input.lead.id,
    provider: completion.provider,
    model: completion.model,
    input_tokens: completion.inputTokens,
    output_tokens: completion.outputTokens,
    status: "succeeded",
  });

  return {
    output: parsedOutput.data,
    completion: {
      provider: completion.provider,
      model: completion.model,
      inputTokens: completion.inputTokens,
      outputTokens: completion.outputTokens,
    },
    warnings: uniqueNotes([
      ...warnings,
      ...parsedOutput.data.missing_information_warnings,
    ]),
  };
}

async function resolveTone(
  requested: EmailDraftTone | undefined,
): Promise<EmailDraftTone> {
  if (requested) {
    return requested;
  }
  const profile = await getOrganizationProfile();
  return profile.defaultEmailTone ?? "professional";
}

export async function getLeadEmailDrafts(
  inputLeadId: string,
): Promise<EmailDraft[]> {
  const parsedLeadId = leadIdSchema.safeParse(inputLeadId);
  if (!parsedLeadId.success) {
    throw new AppError("The lead ID is invalid.", "INVALID_LEAD_ID", 400);
  }
  const leadId = parsedLeadId.data;
  const context = await getOrganizationContext();
  assertCanManageEmailDrafts(context.role);
  const supabase = await createSupabaseServerClient();
  await requireLead(supabase, context.organizationId, leadId);
  return listDraftsForLead(supabase, context.organizationId, leadId);
}

export async function generateEmailDraft(input: unknown): Promise<EmailDraft> {
  const parsed = generateEmailDraftSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "Choose a valid lead, tone, and response objective.",
      "INVALID_EMAIL_DRAFT_REQUEST",
      400,
    );
  }

  const context = await getOrganizationContext();
  assertCanManageEmailDrafts(context.role);
  const supabase = await createSupabaseServerClient();
  const lead = await requireLead(
    supabase,
    context.organizationId,
    parsed.data.leadId,
  );
  const existing = await listDraftsForLead(
    supabase,
    context.organizationId,
    lead.id,
  );
  const latest = existing[0];
  if (
    latest &&
    Date.now() - new Date(latest.created_at).getTime() < GENERATE_COOLDOWN_MS
  ) {
    throw new AppError(
      "A draft was just generated. Wait a moment before creating another.",
      "EMAIL_DRAFT_RATE_LIMITED",
      429,
    );
  }

  const tone = await resolveTone(parsed.data.tone);
  const generated = await generateDraftContent({
    lead,
    tone,
    objective: parsed.data.objective,
  });

  const { data, error } = await supabase
    .from("email_drafts")
    .insert({
      organization_id: context.organizationId,
      lead_id: lead.id,
      subject: generated.output.subject,
      body: generated.output.email_body,
      status: "draft",
      tone,
      objective: parsed.data.objective,
      personalization_notes: generated.output.personalization_notes,
      missing_information_warnings: generated.warnings,
      created_by: context.userId,
    })
    .select("*")
    .single();

  if (error || !data) {
    databaseError(
      "Could not save the generated draft.",
      "email_draft.insert_failed",
      error,
    );
  }
  return data;
}

export async function saveEmailDraft(input: unknown): Promise<EmailDraft> {
  return editEmailDraft(input);
}

export async function editEmailDraft(input: unknown): Promise<EmailDraft> {
  const parsed = saveEmailDraftSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "Review the subject, body, tone, and objective before saving.",
      "INVALID_EMAIL_DRAFT",
      400,
    );
  }

  const context = await getOrganizationContext();
  assertCanManageEmailDrafts(context.role);
  const supabase = await createSupabaseServerClient();
  const draft = await requireDraft(
    supabase,
    context.organizationId,
    parsed.data.draftId,
  );
  await requireLead(supabase, context.organizationId, draft.lead_id);

  const contentChanged =
    draft.subject !== parsed.data.subject ||
    draft.body !== parsed.data.body ||
    draft.tone !== parsed.data.tone ||
    draft.objective !== parsed.data.objective;
  const nextStatus =
    draft.status === "approved" && contentChanged
      ? "draft"
      : draft.status === "rejected" && contentChanged
        ? "draft"
        : draft.status;

  const { data, error } = await supabase
    .from("email_drafts")
    .update({
      subject: parsed.data.subject,
      body: parsed.data.body,
      tone: parsed.data.tone,
      objective: parsed.data.objective,
      status: nextStatus === "sent" ? "draft" : nextStatus,
      approved_by: nextStatus === "approved" ? draft.approved_by : null,
      approved_at: nextStatus === "approved" ? draft.approved_at : null,
      rejected_by: nextStatus === "rejected" ? draft.rejected_by : null,
      rejected_at: nextStatus === "rejected" ? draft.rejected_at : null,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", draft.id)
    .select("*")
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not save the email draft.",
      "email_draft.update_failed",
      error,
    );
  }
  if (!data) {
    throw new AppError("Email draft not found.", "EMAIL_DRAFT_NOT_FOUND", 404);
  }
  return data;
}

export async function regenerateEmailDraft(
  input: unknown,
): Promise<EmailDraft> {
  const parsed = generateEmailDraftSchema
    .extend({ draftId: emailDraftIdSchema })
    .safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "Choose a valid draft, tone, and response objective.",
      "INVALID_EMAIL_DRAFT_REQUEST",
      400,
    );
  }

  const context = await getOrganizationContext();
  assertCanManageEmailDrafts(context.role);
  const supabase = await createSupabaseServerClient();
  const draft = await requireDraft(
    supabase,
    context.organizationId,
    parsed.data.draftId,
  );
  const lead = await requireLead(
    supabase,
    context.organizationId,
    parsed.data.leadId,
  );
  if (draft.lead_id !== lead.id) {
    throw new AppError("Email draft not found.", "EMAIL_DRAFT_NOT_FOUND", 404);
  }

  const tone = await resolveTone(parsed.data.tone);
  const generated = await generateDraftContent({
    lead,
    tone,
    objective: parsed.data.objective,
  });

  const { data, error } = await supabase
    .from("email_drafts")
    .update({
      subject: generated.output.subject,
      body: generated.output.email_body,
      tone,
      objective: parsed.data.objective,
      personalization_notes: generated.output.personalization_notes,
      missing_information_warnings: generated.warnings,
      status: "draft",
      approved_by: null,
      approved_at: null,
      rejected_by: null,
      rejected_at: null,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", draft.id)
    .select("*")
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not save the regenerated draft.",
      "email_draft.regenerate_failed",
      error,
    );
  }
  if (!data) {
    throw new AppError("Email draft not found.", "EMAIL_DRAFT_NOT_FOUND", 404);
  }
  return data;
}

export async function approveEmailDraft(
  inputDraftId: unknown,
): Promise<EmailDraft> {
  const draftId = emailDraftIdSchema.safeParse(inputDraftId);
  if (!draftId.success) {
    throw new AppError(
      "The draft ID is invalid.",
      "INVALID_EMAIL_DRAFT_ID",
      400,
    );
  }

  const context = await getOrganizationContext();
  assertCanManageEmailDrafts(context.role);
  const supabase = await createSupabaseServerClient();
  const draft = await requireDraft(
    supabase,
    context.organizationId,
    draftId.data,
  );
  await requireLead(supabase, context.organizationId, draft.lead_id);

  if (draft.status === "rejected") {
    throw new AppError(
      "Rejected drafts cannot be approved. Edit or regenerate the draft first.",
      "EMAIL_DRAFT_REJECTED",
      409,
    );
  }

  const { data, error } = await supabase
    .from("email_drafts")
    .update({
      status: "approved",
      approved_by: context.userId,
      approved_at: new Date().toISOString(),
      rejected_by: null,
      rejected_at: null,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", draft.id)
    .select("*")
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not approve the email draft.",
      "email_draft.approve_failed",
      error,
    );
  }
  if (!data) {
    throw new AppError("Email draft not found.", "EMAIL_DRAFT_NOT_FOUND", 404);
  }
  return data;
}

export async function rejectEmailDraft(
  inputDraftId: unknown,
): Promise<EmailDraft> {
  const draftId = emailDraftIdSchema.safeParse(inputDraftId);
  if (!draftId.success) {
    throw new AppError(
      "The draft ID is invalid.",
      "INVALID_EMAIL_DRAFT_ID",
      400,
    );
  }

  const context = await getOrganizationContext();
  assertCanManageEmailDrafts(context.role);
  const supabase = await createSupabaseServerClient();
  const draft = await requireDraft(
    supabase,
    context.organizationId,
    draftId.data,
  );
  await requireLead(supabase, context.organizationId, draft.lead_id);

  const { data, error } = await supabase
    .from("email_drafts")
    .update({
      status: "rejected",
      rejected_by: context.userId,
      rejected_at: new Date().toISOString(),
      approved_by: null,
      approved_at: null,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", draft.id)
    .select("*")
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not reject the email draft.",
      "email_draft.reject_failed",
      error,
    );
  }
  if (!data) {
    throw new AppError("Email draft not found.", "EMAIL_DRAFT_NOT_FOUND", 404);
  }
  return data;
}
