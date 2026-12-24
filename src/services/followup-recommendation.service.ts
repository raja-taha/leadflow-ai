import "server-only";

import { createHash } from "node:crypto";
import { getAIProvider } from "@/lib/ai";
import {
  buildFollowupRecommendationPrompt,
  FOLLOWUP_RECOMMENDATION_SYSTEM_PROMPT,
} from "@/lib/ai/prompts/followup-recommendation";
import type { AIProvider } from "@/lib/ai/types";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AIUsageStatus, Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIUsageLogInput } from "@/types/qualification";
import type { FollowupRecommendation } from "@/types/followup";
import { leadIdSchema } from "@/services/lead.validation";
import { followupRecommendationOutputSchema } from "@/services/followup-recommendation.validation";
import {
  shouldRecommendFollowup,
  suggestedFollowupAt,
} from "@/services/followup.schedule";
import { createFollowupTask } from "@/services/followup.service";
import { toDateTimeLocalValue } from "@/lib/timezone";
import { getOrganizationTimeZone } from "@/services/followup.service";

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
  throw new AppError(message, "FOLLOWUP_RECOMMENDATION_DATABASE_ERROR", 500);
}

function classifyProviderFailure(error: unknown): {
  usageStatus: AIUsageStatus;
  message: string;
  code: string;
} {
  const candidate =
    typeof error === "object" && error !== null
      ? (error as { name?: unknown; status?: unknown; code?: unknown })
      : {};
  const name = typeof candidate.name === "string" ? candidate.name : "";
  const code = typeof candidate.code === "string" ? candidate.code : "";
  if (candidate.status === 429 || code.toLowerCase().includes("rate_limit")) {
    return {
      usageStatus: "rate_limited",
      message: "The AI provider is busy. Retry in a little while.",
      code: "FOLLOWUP_RECOMMENDATION_RATE_LIMITED",
    };
  }
  if (
    /timeout/i.test(name) ||
    code === "ETIMEDOUT" ||
    code === "ECONNABORTED"
  ) {
    return {
      usageStatus: "timed_out",
      message: "Follow-up recommendation timed out. Retry when ready.",
      code: "FOLLOWUP_RECOMMENDATION_TIMED_OUT",
    };
  }
  return {
    usageStatus: "failed",
    message: "The follow-up recommendation could not be generated.",
    code: "FOLLOWUP_RECOMMENDATION_PROVIDER_ERROR",
  };
}

async function recordUsage(
  supabase: SupabaseClient<Database>,
  usage: AIUsageLogInput,
): Promise<void> {
  const { error } = await supabase.from("ai_usage_logs").insert(usage);
  if (error) {
    logger.warn("followup_recommendation.usage_log_write_failed");
  }
}

export function buildFollowupContextHash(input: unknown): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

async function loadLeadContext(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  leadId: string,
) {
  const { data: lead, error } = await supabase
    .from("leads")
    .select(
      "id, name, company, source, status, temperature, message, created_at, updated_at",
    )
    .eq("organization_id", organizationId)
    .eq("id", leadId)
    .maybeSingle();
  if (error) {
    databaseError(
      "Could not load the lead.",
      "followup_recommendation.lead_lookup_failed",
      error,
    );
  }
  if (!lead) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }

  const [qualificationResult, tasksResult, draftsResult] = await Promise.all([
    supabase
      .from("lead_qualifications")
      .select(
        "id, status, score, temperature, summary, recommended_action, updated_at",
      )
      .eq("organization_id", organizationId)
      .eq("lead_id", leadId)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("followup_tasks")
      .select("id, title, status, due_at, priority, updated_at")
      .eq("organization_id", organizationId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("email_drafts")
      .select("id, subject, status, created_at, updated_at")
      .eq("organization_id", organizationId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (qualificationResult.error || tasksResult.error || draftsResult.error) {
    databaseError(
      "Could not load follow-up recommendation context.",
      "followup_recommendation.context_failed",
      qualificationResult.error ?? tasksResult.error ?? draftsResult.error,
    );
  }

  return {
    lead,
    qualification: qualificationResult.data,
    tasks: tasksResult.data ?? [],
    drafts: draftsResult.data ?? [],
  };
}

export async function getLatestLeadRecommendation(
  inputLeadId: string,
): Promise<FollowupRecommendation | null> {
  const parsed = leadIdSchema.safeParse(inputLeadId);
  if (!parsed.success) {
    throw new AppError("The lead ID is invalid.", "INVALID_LEAD_ID", 400);
  }
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("followup_recommendations")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("lead_id", parsed.data)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    databaseError(
      "Could not load the follow-up recommendation.",
      "followup_recommendation.read_failed",
      error,
    );
  }
  return data;
}

export async function recommendLeadFollowup(
  inputLeadId: string,
): Promise<FollowupRecommendation> {
  const parsed = leadIdSchema.safeParse(inputLeadId);
  if (!parsed.success) {
    throw new AppError("The lead ID is invalid.", "INVALID_LEAD_ID", 400);
  }
  const leadId = parsed.data;
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const loaded = await loadLeadContext(
    supabase,
    context.organizationId,
    leadId,
  );

  if (!shouldRecommendFollowup(loaded.lead.status)) {
    throw new AppError(
      "Converted and lost leads do not receive routine follow-up recommendations.",
      "FOLLOWUP_RECOMMENDATION_SKIPPED",
      409,
    );
  }

  const contextHash = buildFollowupContextHash({
    lead: loaded.lead,
    qualification: loaded.qualification,
    tasks: loaded.tasks,
    drafts: loaded.drafts,
    lastContactAt: null,
  });

  const { data: existing, error: existingError } = await supabase
    .from("followup_recommendations")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("lead_id", leadId)
    .eq("context_hash", contextHash)
    .maybeSingle();
  if (existingError) {
    databaseError(
      "Could not check existing recommendations.",
      "followup_recommendation.existing_failed",
      existingError,
    );
  }
  if (existing) {
    return existing;
  }

  const pendingTask = loaded.tasks.find((task) => task.status === "pending");
  if (pendingTask) {
    throw new AppError(
      "This lead already has an active follow-up task.",
      "FOLLOWUP_ACTIVE_EXISTS",
      409,
    );
  }

  let provider: AIProvider;
  try {
    provider = getAIProvider();
  } catch {
    logger.error("followup_recommendation.provider_configuration_failed");
    throw new AppError(
      "The AI provider is not configured.",
      "FOLLOWUP_RECOMMENDATION_PROVIDER_ERROR",
      500,
    );
  }

  const defaultAt = suggestedFollowupAt(
    loaded.lead.temperature,
    loaded.lead.status,
  );

  let completion;
  try {
    completion = await provider.generateText({
      systemPrompt: FOLLOWUP_RECOMMENDATION_SYSTEM_PROMPT,
      userPrompt: buildFollowupRecommendationPrompt({
        lead: {
          name: loaded.lead.name,
          company: loaded.lead.company,
          source: loaded.lead.source,
          status: loaded.lead.status,
          temperature: loaded.lead.temperature,
          message: loaded.lead.message,
          createdAt: loaded.lead.created_at,
          updatedAt: loaded.lead.updated_at,
        },
        qualification: loaded.qualification
          ? {
              score: loaded.qualification.score,
              temperature: loaded.qualification.temperature,
              summary: loaded.qualification.summary,
              recommendedAction: loaded.qualification.recommended_action,
            }
          : null,
        followups: loaded.tasks.map((task) => ({
          title: task.title,
          status: task.status,
          dueAt: task.due_at,
          priority: task.priority,
        })),
        drafts: loaded.drafts.map((draft) => ({
          subject: draft.subject,
          status: draft.status,
          createdAt: draft.created_at,
        })),
        lastContactAt: null,
        defaultSuggestedAt: defaultAt,
      }),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      responseFormat: "json",
      timeoutMs: REQUEST_TIMEOUT_MS,
    });
  } catch (error) {
    const failure = classifyProviderFailure(error);
    await recordUsage(supabase, {
      organization_id: context.organizationId,
      lead_id: leadId,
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
  const output = followupRecommendationOutputSchema.safeParse(parsedJson);
  if (!output.success || output.data.human_review_needed !== true) {
    await recordUsage(supabase, {
      organization_id: context.organizationId,
      lead_id: leadId,
      provider: completion.provider,
      model: completion.model,
      input_tokens: completion.inputTokens,
      output_tokens: completion.outputTokens,
      status: "invalid_output",
    });
    throw new AppError(
      "The recommendation returned an unusable result.",
      "FOLLOWUP_RECOMMENDATION_INVALID_OUTPUT",
      502,
    );
  }

  const suggestedAt =
    Number.isNaN(Date.parse(output.data.suggested_follow_up_at)) && defaultAt
      ? defaultAt
      : output.data.suggested_follow_up_at;

  const { data, error } = await supabase
    .from("followup_recommendations")
    .insert({
      organization_id: context.organizationId,
      lead_id: leadId,
      context_hash: contextHash,
      recommended_action: output.data.recommended_action,
      suggested_follow_up_at:
        suggestedAt ?? defaultAt ?? new Date().toISOString(),
      suggested_title: output.data.suggested_title,
      suggested_description: output.data.suggested_description,
      reason: output.data.reason,
      priority: output.data.priority,
      human_review_needed: true,
      known_facts: output.data.known_facts,
      assumptions: output.data.assumptions,
      status: "pending",
      model: completion.model,
    })
    .select("*")
    .single();

  await recordUsage(supabase, {
    organization_id: context.organizationId,
    lead_id: leadId,
    provider: completion.provider,
    model: completion.model,
    input_tokens: completion.inputTokens,
    output_tokens: completion.outputTokens,
    status: error ? "persistence_failed" : "succeeded",
  });

  if (error) {
    if (error.code === "23505") {
      const { data: duplicate } = await supabase
        .from("followup_recommendations")
        .select("*")
        .eq("organization_id", context.organizationId)
        .eq("lead_id", leadId)
        .eq("context_hash", contextHash)
        .maybeSingle();
      if (duplicate) {
        return duplicate;
      }
    }
    databaseError(
      "Could not save the follow-up recommendation.",
      "followup_recommendation.insert_failed",
      error,
    );
  }

  return data;
}

export async function scheduleRecommendedFollowup(input: {
  recommendationId: string;
  dueAtLocal: string;
  assignedTo?: string | null;
}): Promise<void> {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data: recommendation, error } = await supabase
    .from("followup_recommendations")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("id", input.recommendationId)
    .maybeSingle();
  if (error) {
    databaseError(
      "Could not load the recommendation.",
      "followup_recommendation.schedule_lookup_failed",
      error,
    );
  }
  if (!recommendation) {
    throw new AppError(
      "Follow-up recommendation not found.",
      "FOLLOWUP_RECOMMENDATION_NOT_FOUND",
      404,
    );
  }

  await createFollowupTask(
    {
      leadId: recommendation.lead_id,
      title: recommendation.suggested_title,
      description: recommendation.suggested_description ?? "",
      dueAtLocal: input.dueAtLocal,
      assignedTo: input.assignedTo ?? "",
      priority: recommendation.priority,
    },
    {
      source: "ai_recommendation",
      recommendationId: recommendation.id,
    },
  );

  await supabase
    .from("followup_recommendations")
    .update({ status: "scheduled" })
    .eq("organization_id", context.organizationId)
    .eq("id", recommendation.id);
}

export async function recommendedDueAtLocal(
  recommendation: FollowupRecommendation,
): Promise<string> {
  const timeZone = await getOrganizationTimeZone();
  return toDateTimeLocalValue(recommendation.suggested_follow_up_at, timeZone);
}
