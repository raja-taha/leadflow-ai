import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { getAIProvider } from "@/lib/ai";
import {
  buildFollowupRecommendationPrompt,
  FOLLOWUP_RECOMMENDATION_SYSTEM_PROMPT,
} from "@/lib/ai/prompts/followup-recommendation";
import { getFollowupCronEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  DEFAULT_TIMEZONE,
  endOfZonedDayUtc,
  resolveTimeZone,
  startOfZonedDayUtc,
  zonedDateStamp,
} from "@/lib/timezone";
import { followupRecommendationOutputSchema } from "@/services/followup-recommendation.validation";
import {
  shouldRecommendFollowup,
  suggestedFollowupAt,
} from "@/services/followup.schedule";
import { createNotification } from "@/services/notification.service";

const REQUEST_TIMEOUT_MS = 25_000;
const MAX_OUTPUT_TOKENS = 900;
const MAX_LEADS_PER_RUN = 25;

export type FollowupAutomationResult = {
  organizationsProcessed: number;
  recommendationsCreated: number;
  recommendationsReused: number;
  notificationsCreated: number;
  skipped: number;
  failures: number;
};

function secretsMatch(provided: string, expected: string): boolean {
  const left = createHash("sha256").update(provided).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

export function assertFollowupCronSecret(headerValue: string | null): void {
  let expected: string;
  try {
    expected = getFollowupCronEnv().FOLLOWUP_CRON_SECRET;
  } catch {
    throw new AppError(
      "Follow-up processing is not configured.",
      "FOLLOWUP_CRON_UNAVAILABLE",
      503,
    );
  }

  const token = headerValue?.startsWith("Bearer ")
    ? headerValue.slice("Bearer ".length)
    : "";
  if (!token || !secretsMatch(token, expected)) {
    throw new AppError("Unauthorized.", "FOLLOWUP_CRON_UNAUTHORIZED", 401);
  }
}

export async function processFollowupAutomation(): Promise<FollowupAutomationResult> {
  const supabase = createSupabaseServiceClient();
  const result: FollowupAutomationResult = {
    organizationsProcessed: 0,
    recommendationsCreated: 0,
    recommendationsReused: 0,
    notificationsCreated: 0,
    skipped: 0,
    failures: 0,
  };

  const { data: organizations, error: orgError } = await supabase
    .from("organizations")
    .select("id, timezone");
  if (orgError) {
    logger.error("followup_automation.organizations_failed");
    throw new AppError(
      "Could not load organizations for follow-up processing.",
      "FOLLOWUP_AUTOMATION_FAILED",
      500,
    );
  }

  for (const organization of organizations ?? []) {
    result.organizationsProcessed += 1;
    const timeZone = resolveTimeZone(organization.timezone ?? DEFAULT_TIMEZONE);
    const now = new Date();
    const today = zonedDateStamp(now, timeZone);
    const startToday = startOfZonedDayUtc(now, timeZone).toISOString();
    const endToday = endOfZonedDayUtc(now, timeZone).toISOString();

    const { data: pendingTasks } = await supabase
      .from("followup_tasks")
      .select("id, title, assigned_to, due_at, status")
      .eq("organization_id", organization.id)
      .eq("status", "pending");

    for (const task of pendingTasks ?? []) {
      if (!task.assigned_to) {
        continue;
      }
      const due = new Date(task.due_at).getTime();
      const kind =
        due < now.getTime()
          ? "followup_overdue"
          : due >= new Date(startToday).getTime() &&
              due <= new Date(endToday).getTime()
            ? "followup_due_today"
            : null;
      if (!kind) {
        continue;
      }
      await createNotification(supabase, {
        organizationId: organization.id,
        userId: task.assigned_to,
        taskId: task.id,
        kind,
        title:
          kind === "followup_overdue"
            ? "Follow-up overdue"
            : "Follow-up due today",
        body: task.title,
        occurrenceDate: today,
      });
      result.notificationsCreated += 1;
    }

    const { data: leads } = await supabase
      .from("leads")
      .select(
        "id, name, company, source, status, temperature, message, created_at, updated_at",
      )
      .eq("organization_id", organization.id)
      .in("status", ["new", "contacted", "qualified"])
      .order("updated_at", { ascending: true })
      .limit(MAX_LEADS_PER_RUN);

    for (const lead of leads ?? []) {
      if (!shouldRecommendFollowup(lead.status)) {
        result.skipped += 1;
        continue;
      }

      const [{ data: tasks }, { data: drafts }, { data: qualification }] =
        await Promise.all([
          supabase
            .from("followup_tasks")
            .select("id, title, status, due_at, priority, updated_at")
            .eq("organization_id", organization.id)
            .eq("lead_id", lead.id),
          supabase
            .from("email_drafts")
            .select("id, subject, status, created_at, updated_at")
            .eq("organization_id", organization.id)
            .eq("lead_id", lead.id),
          supabase
            .from("lead_qualifications")
            .select(
              "id, status, score, temperature, summary, recommended_action, updated_at",
            )
            .eq("organization_id", organization.id)
            .eq("lead_id", lead.id)
            .eq("status", "completed")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

      if ((tasks ?? []).some((task) => task.status === "pending")) {
        result.skipped += 1;
        continue;
      }

      const contextHash = createHash("sha256")
        .update(
          JSON.stringify({
            lead,
            qualification,
            tasks: tasks ?? [],
            drafts: drafts ?? [],
            lastContactAt: null,
          }),
        )
        .digest("hex");

      const { data: existing } = await supabase
        .from("followup_recommendations")
        .select("id")
        .eq("organization_id", organization.id)
        .eq("lead_id", lead.id)
        .eq("context_hash", contextHash)
        .maybeSingle();
      if (existing) {
        result.recommendationsReused += 1;
        continue;
      }

      try {
        const provider = getAIProvider();
        const completion = await provider.generateText({
          systemPrompt: FOLLOWUP_RECOMMENDATION_SYSTEM_PROMPT,
          userPrompt: buildFollowupRecommendationPrompt({
            lead: {
              name: lead.name,
              company: lead.company,
              source: lead.source,
              status: lead.status,
              temperature: lead.temperature,
              message: lead.message,
              createdAt: lead.created_at,
              updatedAt: lead.updated_at,
            },
            qualification: qualification
              ? {
                  score: qualification.score,
                  temperature: qualification.temperature,
                  summary: qualification.summary,
                  recommendedAction: qualification.recommended_action,
                }
              : null,
            followups: (tasks ?? []).map((task) => ({
              title: task.title,
              status: task.status,
              dueAt: task.due_at,
              priority: task.priority,
            })),
            drafts: (drafts ?? []).map((draft) => ({
              subject: draft.subject,
              status: draft.status,
              createdAt: draft.created_at,
            })),
            lastContactAt: null,
            defaultSuggestedAt: suggestedFollowupAt(
              lead.temperature,
              lead.status,
              now,
            ),
          }),
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          responseFormat: "json",
          timeoutMs: REQUEST_TIMEOUT_MS,
        });

        let parsedJson: unknown = null;
        try {
          parsedJson = JSON.parse(completion.text);
        } catch {
          parsedJson = null;
        }
        const output = followupRecommendationOutputSchema.safeParse(parsedJson);
        await supabase.from("ai_usage_logs").insert({
          organization_id: organization.id,
          lead_id: lead.id,
          provider: completion.provider,
          model: completion.model,
          input_tokens: completion.inputTokens,
          output_tokens: completion.outputTokens,
          status: output.success ? "succeeded" : "invalid_output",
        });

        if (!output.success) {
          result.failures += 1;
          continue;
        }

        const { error: insertError } = await supabase
          .from("followup_recommendations")
          .insert({
            organization_id: organization.id,
            lead_id: lead.id,
            context_hash: contextHash,
            recommended_action: output.data.recommended_action,
            suggested_follow_up_at: output.data.suggested_follow_up_at,
            suggested_title: output.data.suggested_title,
            suggested_description: output.data.suggested_description,
            reason: output.data.reason,
            priority: output.data.priority,
            human_review_needed: true,
            known_facts: output.data.known_facts,
            assumptions: output.data.assumptions,
            status: "pending",
            model: completion.model,
          });

        if (insertError && insertError.code !== "23505") {
          result.failures += 1;
        } else if (insertError?.code === "23505") {
          result.recommendationsReused += 1;
        } else {
          result.recommendationsCreated += 1;
        }
      } catch {
        result.failures += 1;
        logger.error("followup_automation.lead_failed");
      }
    }
  }

  return result;
}
