import { describe, expect, it } from "vitest";
import {
  dueAtFromLocal,
  followupMutationSchema,
  isOverdue,
  parseFollowupListQuery,
} from "./followup.validation";
import {
  shouldRecommendFollowup,
  suggestedFollowupAt,
} from "./followup.schedule";
import { followupRecommendationOutputSchema } from "./followup-recommendation.validation";

describe("follow-up validation", () => {
  it("accepts a complete task payload", () => {
    expect(
      followupMutationSchema.parse({
        leadId: "20000000-0000-4000-8000-000000000002",
        title: "Call the lead",
        description: "Ask about scope.",
        dueAtLocal: "2026-12-25T10:00",
        assignedTo: "",
        priority: "high",
      }).assignedTo,
    ).toBeNull();
  });

  it("converts local due times with the organization timezone", () => {
    expect(dueAtFromLocal("2026-12-25T10:00", "UTC")).toBe(
      "2026-12-25T10:00:00.000Z",
    );
  });

  it("detects overdue pending tasks only", () => {
    const now = new Date("2026-12-24T12:00:00.000Z");
    expect(isOverdue("pending", "2026-12-24T11:00:00.000Z", now)).toBe(true);
    expect(isOverdue("completed", "2026-12-24T11:00:00.000Z", now)).toBe(false);
  });

  it("parses dashboard filters", () => {
    expect(
      parseFollowupListQuery({ bucket: "overdue", priority: "high" }),
    ).toMatchObject({ bucket: "overdue", priority: "high", page: 1 });
  });
});

describe("follow-up scheduling defaults", () => {
  it("skips converted and lost leads", () => {
    expect(shouldRecommendFollowup("converted")).toBe(false);
    expect(shouldRecommendFollowup("lost")).toBe(false);
    expect(suggestedFollowupAt("hot", "lost")).toBeNull();
  });

  it("prioritizes hot leads with a shorter default delay", () => {
    const now = new Date("2026-12-24T00:00:00.000Z");
    expect(suggestedFollowupAt("hot", "new", now)).toBe(
      "2026-12-24T04:00:00.000Z",
    );
    expect(suggestedFollowupAt("cold", "new", now)).toBe(
      "2026-12-31T00:00:00.000Z",
    );
  });
});

describe("follow-up recommendation validation", () => {
  it("accepts a structured recommendation that requires human review", () => {
    expect(
      followupRecommendationOutputSchema.parse({
        recommended_action: "follow_up_unanswered_inquiry",
        suggested_follow_up_at: "2026-12-25T10:00:00.000Z",
        suggested_title: "Follow up on the website inquiry",
        suggested_description:
          "Ask whether they still want to discuss the project.",
        reason: "The inquiry has no recorded reply data.",
        priority: "high",
        human_review_needed: true,
        known_facts: ["The lead submitted an inquiry."],
        assumptions: ["The lead may still be interested."],
      }).priority,
    ).toBe("high");
  });

  it("rejects invented action names", () => {
    expect(
      followupRecommendationOutputSchema.safeParse({
        recommended_action: "send_sms",
        suggested_follow_up_at: "2026-12-25T10:00:00.000Z",
        suggested_title: "Text the lead",
        suggested_description: "Send a message.",
        reason: "Because.",
        priority: "high",
        human_review_needed: true,
        known_facts: [],
        assumptions: [],
      }).success,
    ).toBe(false);
  });
});
