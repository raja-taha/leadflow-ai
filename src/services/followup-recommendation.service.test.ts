import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  getAIProvider: vi.fn(),
  getOrganizationContext: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai", () => ({ getAIProvider: mocks.getAIProvider }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("@/lib/security/organization-context", () => ({
  getOrganizationContext: mocks.getOrganizationContext,
}));
vi.mock("@/services/followup.service", () => ({
  createFollowupTask: vi.fn(),
  getOrganizationTimeZone: vi.fn(async () => "UTC"),
}));

import { recommendLeadFollowup } from "./followup-recommendation.service";

const organizationId = "10000000-0000-4000-8000-000000000001";
const leadId = "20000000-0000-4000-8000-000000000002";

const validOutput = {
  recommended_action: "follow_up_unanswered_inquiry",
  suggested_follow_up_at: "2026-12-25T10:00:00.000Z",
  suggested_title: "Follow up on the inquiry",
  suggested_description: "Ask whether they still want to discuss the project.",
  reason: "No reply data is available.",
  priority: "medium",
  human_review_needed: true,
  known_facts: ["The lead submitted an inquiry."],
  assumptions: ["The lead may still be interested."],
};

let leadStatus: "new" | "converted" | "lost";
let existingRecommendation: Record<string, unknown> | null;
let pendingTasks: Array<Record<string, unknown>>;
let inserted: Record<string, unknown> | null;
let usageInsert: (row: Record<string, unknown>) => void;
let leadFilter: (column: string, value: string) => void;
let provider: {
  name: "openai";
  model: string;
  generateText: ReturnType<typeof vi.fn>;
};

function createQuery(table: string) {
  const filters: Record<string, string> = {};
  const query = {
    select: vi.fn(() => query),
    insert: vi.fn((row: Record<string, unknown>) => {
      if (table === "ai_usage_logs") {
        usageInsert(row);
      }
      if (table === "followup_recommendations") {
        inserted = {
          id: "50000000-0000-4000-8000-000000000005",
          ...row,
          created_at: "2026-12-24T00:00:00.000Z",
          updated_at: "2026-12-24T00:00:00.000Z",
        };
      }
      return query;
    }),
    update: vi.fn(() => query),
    eq: vi.fn((column: string, value: string) => {
      filters[column] = value;
      if (table === "leads" && column === "organization_id") {
        leadFilter(column, value);
      }
      return query;
    }),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn(async () => {
      if (table === "leads") {
        return {
          data: {
            id: leadId,
            name: "Taylor",
            company: null,
            source: "website",
            status: leadStatus,
            temperature: "warm",
            message: "We need a website.",
            created_at: "2026-12-24T00:00:00.000Z",
            updated_at: "2026-12-24T00:00:00.000Z",
          },
          error: null,
        };
      }
      if (table === "lead_qualifications") {
        return { data: null, error: null };
      }
      if (table === "followup_recommendations") {
        return { data: existingRecommendation, error: null };
      }
      return { data: null, error: null };
    }),
    single: vi.fn(async () => ({ data: inserted, error: null })),
    then(
      resolve: (value: { data: unknown; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) {
      if (table === "followup_tasks") {
        return Promise.resolve({ data: pendingTasks, error: null }).then(
          resolve,
          reject,
        );
      }
      if (table === "email_drafts") {
        return Promise.resolve({ data: [], error: null }).then(resolve, reject);
      }
      return Promise.resolve({ data: [], error: null }).then(resolve, reject);
    },
  };
  return query;
}

describe("follow-up recommendation service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leadStatus = "new";
    existingRecommendation = null;
    pendingTasks = [];
    inserted = null;
    usageInsert = vi.fn();
    leadFilter = vi.fn();
    provider = {
      name: "openai",
      model: "gpt-4.1-mini",
      generateText: vi.fn().mockResolvedValue({
        text: JSON.stringify(validOutput),
        provider: "openai",
        model: "gpt-4.1-mini",
        inputTokens: 110,
        outputTokens: 70,
      }),
    };
    mocks.getOrganizationContext.mockResolvedValue({
      userId: "user-a",
      organizationId,
      organizationName: "Org A",
      organizationSlug: "org-a",
      role: "member",
    });
    mocks.getAIProvider.mockReturnValue(provider);
    mocks.createSupabaseServerClient.mockResolvedValue({
      from(table: string) {
        return createQuery(table);
      },
    });
  });

  it("stores a validated recommendation and usage metrics", async () => {
    const recommendation = await recommendLeadFollowup(leadId);
    expect(recommendation.suggested_title).toBe(validOutput.suggested_title);
    expect(usageInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        organization_id: organizationId,
        lead_id: leadId,
        status: "succeeded",
        input_tokens: 110,
      }),
    );
  });

  it("reuses an unchanged recommendation instead of calling AI again", async () => {
    existingRecommendation = {
      id: "existing",
      suggested_title: "Existing recommendation",
    };
    const recommendation = await recommendLeadFollowup(leadId);
    expect(recommendation.id).toBe("existing");
    expect(provider.generateText).not.toHaveBeenCalled();
  });

  it("does not recommend routine follow-ups for converted leads", async () => {
    leadStatus = "converted";
    await expect(recommendLeadFollowup(leadId)).rejects.toMatchObject({
      code: "FOLLOWUP_RECOMMENDATION_SKIPPED",
    });
    expect(provider.generateText).not.toHaveBeenCalled();
  });

  it("does not recommend routine follow-ups for lost leads", async () => {
    leadStatus = "lost";
    await expect(recommendLeadFollowup(leadId)).rejects.toMatchObject({
      code: "FOLLOWUP_RECOMMENDATION_SKIPPED",
    });
  });

  it("refuses a second recommendation while an active task exists", async () => {
    pendingTasks = [{ id: "task", status: "pending", title: "Open task" }];
    await expect(recommendLeadFollowup(leadId)).rejects.toMatchObject({
      code: "FOLLOWUP_ACTIVE_EXISTS",
    });
  });

  it("records provider failures without storing a recommendation", async () => {
    provider.generateText.mockRejectedValue({ status: 429 });
    await expect(recommendLeadFollowup(leadId)).rejects.toMatchObject({
      code: "FOLLOWUP_RECOMMENDATION_RATE_LIMITED",
    });
    expect(inserted).toBeNull();
    expect(usageInsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: "rate_limited" }),
    );
  });
});
