import "server-only";

import { getAIProvider } from "@/lib/ai";
import {
  buildLeadQualificationPrompt,
  LEAD_QUALIFICATION_SYSTEM_PROMPT,
} from "@/lib/ai/prompts/lead-qualification";
import type { AIProvider } from "@/lib/ai/types";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type {
  AIUsageStatus,
  QualificationErrorCode,
} from "@/lib/supabase/database.types";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AIUsageLogInput,
  LeadQualification,
  QualificationState,
} from "@/types/qualification";
import { leadIdSchema } from "@/services/lead.validation";
import { qualificationOutputSchema } from "@/services/qualification.validation";

const STALE_ATTEMPT_MS = 2 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 25_000;
const MAX_OUTPUT_TOKENS = 900;

function databaseError(message: string, event: string, error?: unknown): never {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code.slice(0, 24)
      : null;
  logger.error(code ? `${event}:${code}` : event);
  throw new AppError(message, "QUALIFICATION_DATABASE_ERROR", 500);
}

function validateLeadId(input: unknown): string {
  const parsed = leadIdSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("The lead ID is invalid.", "INVALID_LEAD_ID", 400);
  }
  return parsed.data;
}

function isStale(createdAt: string): boolean {
  return Date.now() - new Date(createdAt).getTime() >= STALE_ATTEMPT_MS;
}

function classifyProviderFailure(error: unknown): {
  errorCode: QualificationErrorCode;
  usageStatus: AIUsageStatus;
} {
  const candidate =
    typeof error === "object" && error !== null
      ? (error as { name?: unknown; status?: unknown; code?: unknown })
      : {};
  const name = typeof candidate.name === "string" ? candidate.name : "";
  const code = typeof candidate.code === "string" ? candidate.code : "";

  if (candidate.status === 429 || code.toLowerCase().includes("rate_limit")) {
    return { errorCode: "rate_limited", usageStatus: "rate_limited" };
  }
  if (
    /timeout/i.test(name) ||
    code === "ETIMEDOUT" ||
    code === "ECONNABORTED"
  ) {
    return { errorCode: "timed_out", usageStatus: "timed_out" };
  }
  return { errorCode: "provider_error", usageStatus: "failed" };
}

async function findLatestQualification(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  leadId: string,
): Promise<LeadQualification | null> {
  const { data, error } = await supabase
    .from("lead_qualifications")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not load the lead qualification.",
      "qualification.read_failed",
      error,
    );
  }
  return data;
}

function createQualificationWriteClient(): SupabaseClient<Database> {
  try {
    return createSupabaseServiceClient();
  } catch {
    logger.error("qualification.service_role_unavailable");
    throw new AppError(
      "Qualification writes are not configured.",
      "QUALIFICATION_WRITE_UNAVAILABLE",
      500,
    );
  }
}

async function setFailed(
  qualificationId: string,
  errorCode: QualificationErrorCode,
): Promise<boolean> {
  const supabase = createQualificationWriteClient();
  const { data, error } = await supabase.rpc("fail_lead_qualification", {
    p_qualification_id: qualificationId,
    p_error_code: errorCode,
  });

  if (error) {
    databaseError(
      "Could not update qualification status.",
      "qualification.failure_persist_failed",
      error,
    );
  }
  return data;
}

async function recordUsage(
  supabase: SupabaseClient<Database>,
  usage: AIUsageLogInput,
): Promise<void> {
  const { error } = await supabase.from("ai_usage_logs").insert(usage);
  if (error) {
    logger.warn(
      error.code
        ? `qualification.usage_log_write_failed:${error.code}`
        : "qualification.usage_log_write_failed",
    );
  }
}

function toQualificationState(
  record: LeadQualification | null,
): QualificationState {
  if (!record) {
    return { status: "not_started", result: null, errorCode: null };
  }

  if (record.status === "pending" && isStale(record.created_at)) {
    return {
      status: "failed",
      result: null,
      errorCode: "interrupted",
      createdAt: record.created_at,
      updatedAt: record.updated_at,
      model: record.model,
    };
  }

  if (record.status !== "completed") {
    return {
      status: record.status,
      result: null,
      errorCode: record.error_code,
      createdAt: record.created_at,
      updatedAt: record.updated_at,
      model: record.model,
    };
  }

  const parsed = qualificationOutputSchema.safeParse({
    temperature: record.temperature,
    score: record.score,
    intent: record.intent,
    urgency: record.urgency,
    budget_signal: record.budget_signal,
    fit: record.fit,
    summary: record.summary,
    positive_signals: record.positive_signals,
    negative_signals: record.negative_signals,
    missing_information: record.missing_information,
    recommended_action: record.recommended_action,
    reasoning: record.reasoning,
  });

  if (!parsed.success) {
    throw new AppError(
      "The stored qualification result is invalid.",
      "INVALID_STORED_QUALIFICATION",
      500,
    );
  }

  return {
    status: "completed",
    result: parsed.data,
    errorCode: null,
    createdAt: record.created_at,
    updatedAt: record.updated_at,
    model: record.model,
  };
}

export async function getLeadQualification(
  inputLeadId: string,
): Promise<QualificationState> {
  const leadId = validateLeadId(inputLeadId);
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, created_at")
    .eq("organization_id", context.organizationId)
    .eq("id", leadId)
    .maybeSingle();

  if (leadError) {
    databaseError(
      "Could not check the lead qualification.",
      "qualification.lead_lookup_failed",
      leadError,
    );
  }
  if (!lead) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }

  const latest = await findLatestQualification(
    supabase,
    context.organizationId,
    leadId,
  );
  if (latest) {
    return toQualificationState(latest);
  }

  const waitingForScheduledAttempt =
    Date.now() - new Date(lead.created_at).getTime() < STALE_ATTEMPT_MS;
  if (!waitingForScheduledAttempt) {
    return { status: "not_started", result: null, errorCode: null };
  }
  return {
    status: "pending",
    result: null,
    errorCode: null,
    createdAt: lead.created_at,
    updatedAt: lead.created_at,
    model: null,
  };
}

export async function qualifyLead(
  inputLeadId: string,
): Promise<LeadQualification> {
  const leadId = validateLeadId(inputLeadId);
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, company, source, message")
    .eq("organization_id", context.organizationId)
    .eq("id", leadId)
    .maybeSingle();

  if (leadError) {
    databaseError(
      "Could not load the lead for qualification.",
      "qualification.lead_lookup_failed",
      leadError,
    );
  }
  if (!lead) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }

  let latest = await findLatestQualification(
    supabase,
    context.organizationId,
    leadId,
  );
  if (latest?.status === "completed") {
    return latest;
  }
  if (latest?.status === "pending") {
    if (!isStale(latest.created_at)) {
      return latest;
    }

    await setFailed(latest.id, "interrupted");
    latest = await findLatestQualification(
      supabase,
      context.organizationId,
      leadId,
    );
    if (latest?.status === "completed") {
      return latest;
    }
    if (latest?.status === "pending" && !isStale(latest.created_at)) {
      return latest;
    }
  }

  const { data: attempt, error: attemptError } = await supabase
    .from("lead_qualifications")
    .insert({
      organization_id: context.organizationId,
      lead_id: leadId,
      status: "pending",
    })
    .select("*")
    .single();

  if (attemptError) {
    if (attemptError.code === "23505") {
      const activeAttempt = await findLatestQualification(
        supabase,
        context.organizationId,
        leadId,
      );
      if (activeAttempt) {
        return activeAttempt;
      }
    }
    databaseError(
      "Could not start lead qualification.",
      "qualification.claim_failed",
      attemptError,
    );
  }

  let provider: AIProvider;
  try {
    provider = getAIProvider();
  } catch {
    logger.error("qualification.provider_configuration_failed");
    await setFailed(attempt.id, "provider_error");
    const failedAttempt = await findLatestQualification(
      supabase,
      context.organizationId,
      leadId,
    );
    if (!failedAttempt) {
      databaseError(
        "Could not load the qualification result.",
        "qualification.result_read_failed",
      );
    }
    return failedAttempt;
  }

  let completion;
  try {
    completion = await provider.generateText({
      systemPrompt: LEAD_QUALIFICATION_SYSTEM_PROMPT,
      userPrompt: buildLeadQualificationPrompt({
        company: lead.company,
        source: lead.source,
        message: lead.message,
      }),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      responseFormat: "json",
      timeoutMs: REQUEST_TIMEOUT_MS,
    });
  } catch (error) {
    const failure = classifyProviderFailure(error);
    logger.error(`qualification.provider_request_failed:${failure.errorCode}`);
    await recordUsage(supabase, {
      organization_id: context.organizationId,
      lead_id: leadId,
      provider: provider.name,
      model: provider.model,
      input_tokens: null,
      output_tokens: null,
      status: failure.usageStatus,
    });
    await setFailed(attempt.id, failure.errorCode);
    const failedAttempt = await findLatestQualification(
      supabase,
      context.organizationId,
      leadId,
    );
    if (!failedAttempt) {
      databaseError(
        "Could not load the qualification result.",
        "qualification.result_read_failed",
      );
    }
    return failedAttempt;
  }

  let output: unknown;
  try {
    output = JSON.parse(completion.text);
  } catch {
    output = null;
  }
  const parsedOutput = qualificationOutputSchema.safeParse(output);
  if (!parsedOutput.success) {
    logger.warn("qualification.output_validation_failed");
    await recordUsage(supabase, {
      organization_id: context.organizationId,
      lead_id: leadId,
      provider: completion.provider,
      model: completion.model,
      input_tokens: completion.inputTokens,
      output_tokens: completion.outputTokens,
      status: "invalid_output",
    });
    await setFailed(attempt.id, "invalid_output");
    const failedAttempt = await findLatestQualification(
      supabase,
      context.organizationId,
      leadId,
    );
    if (!failedAttempt) {
      databaseError(
        "Could not load the qualification result.",
        "qualification.result_read_failed",
      );
    }
    return failedAttempt;
  }

  const qualification = parsedOutput.data;
  const writeClient = createQualificationWriteClient();
  const { data: saved, error: saveError } = await writeClient.rpc(
    "complete_lead_qualification",
    {
      p_qualification_id: attempt.id,
      p_score: qualification.score,
      p_temperature: qualification.temperature,
      p_intent: qualification.intent,
      p_urgency: qualification.urgency,
      p_budget_signal: qualification.budget_signal,
      p_fit: qualification.fit,
      p_summary: qualification.summary,
      p_positive_signals: qualification.positive_signals,
      p_negative_signals: qualification.negative_signals,
      p_missing_information: qualification.missing_information,
      p_recommended_action: qualification.recommended_action,
      p_reasoning: qualification.reasoning,
      p_model: completion.model,
    },
  );

  await recordUsage(supabase, {
    organization_id: context.organizationId,
    lead_id: leadId,
    provider: completion.provider,
    model: completion.model,
    input_tokens: completion.inputTokens,
    output_tokens: completion.outputTokens,
    status: saveError ? "persistence_failed" : "succeeded",
  });

  if (saveError) {
    logger.error("qualification.result_persist_failed");
    await setFailed(attempt.id, "persistence_error");
    throw new AppError(
      "The qualification could not be saved. You can retry the analysis.",
      "QUALIFICATION_PERSIST_FAILED",
      500,
    );
  }

  if (!saved) {
    const latestResult = await findLatestQualification(
      supabase,
      context.organizationId,
      leadId,
    );
    if (latestResult) {
      return latestResult;
    }
    databaseError(
      "The qualification result was not available.",
      "qualification.result_read_failed",
    );
  }

  const completed = await findLatestQualification(
    supabase,
    context.organizationId,
    leadId,
  );
  if (!completed || completed.id !== attempt.id) {
    databaseError(
      "The qualification result was not available.",
      "qualification.result_read_failed",
    );
  }
  return completed;
}
