import { z } from "zod";

export const followupRecommendationOutputSchema = z
  .object({
    recommended_action: z.enum([
      "request_additional_information",
      "schedule_discovery_call",
      "send_approved_response",
      "check_still_interested",
      "follow_up_unanswered_inquiry",
      "close_or_deprioritize",
    ]),
    suggested_follow_up_at: z
      .string()
      .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid timestamp"),
    suggested_title: z.string().trim().min(1).max(200),
    suggested_description: z.string().trim().min(1).max(2000),
    reason: z.string().trim().min(1).max(800),
    priority: z.enum(["low", "medium", "high"]),
    human_review_needed: z.boolean(),
    known_facts: z.array(z.string().trim().min(1).max(240)).max(12),
    assumptions: z.array(z.string().trim().min(1).max(240)).max(8),
  })
  .strict();

export type FollowupRecommendationOutput = z.infer<
  typeof followupRecommendationOutputSchema
>;
