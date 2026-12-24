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

import { AppError } from "@/lib/errors";
import {
  approveEmailDraft,
  editEmailDraft,
  generateEmailDraft,
  regenerateEmailDraft,
  rejectEmailDraft,
} from "./email-draft.service";

const organizationId = "10000000-0000-4000-8000-000000000001";
const otherOrganizationId = "10000000-0000-4000-8000-000000000099";
const leadId = "20000000-0000-4000-8000-000000000002";
const userId = "30000000-0000-4000-8000-000000000003";
const draftId = "40000000-0000-4000-8000-000000000004";

const validOutput = {
  subject: "Re: Website redesign",
  email_body:
    "Hi Taylor, thanks for asking about a website redesign. Could you share the pages involved?",
  tone: "professional",
  objective: "answer_inquiry",
  personalization_notes: ["The inquiry mentions a website redesign."],
  missing_information_warnings: ["Budget was not provided."],
};

let leadFound: boolean;
let drafts: Array<Record<string, unknown>>;
let usageInsert: (row: Record<string, unknown>) => void;
let leadFilter: (column: string, value: string) => void;
let provider: {
  name: "openai";
  model: string;
  generateText: ReturnType<typeof vi.fn>;
};

function makeDraft(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const createdAt = new Date(Date.now() - 60_000).toISOString();
  return {
    id: draftId,
    organization_id: organizationId,
    lead_id: leadId,
    subject: "Existing subject",
    body: "Existing body",
    status: "draft",
    tone: "professional",
    objective: "answer_inquiry",
    personalization_notes: [],
    missing_information_warnings: [],
    created_by: userId,
    approved_by: null,
    approved_at: null,
    rejected_by: null,
    rejected_at: null,
    created_at: createdAt,
    updated_at: createdAt,
    ...overrides,
  };
}

function createQuery(table: string) {
  const filters: Record<string, string> = {};
  let pendingInsert: Record<string, unknown> | null = null;
  let pendingUpdate: Record<string, unknown> | null = null;

  const query = {
    select: vi.fn(() => query),
    insert: vi.fn((row: Record<string, unknown>) => {
      pendingInsert = row;
      if (table === "ai_usage_logs") {
        void usageInsert(row);
      }
      if (table === "email_drafts") {
        drafts.unshift(
          makeDraft({
            ...row,
            id: "50000000-0000-4000-8000-000000000005",
            created_at: new Date().toISOString(),
          }),
        );
      }
      return query;
    }),
    update: vi.fn((row: Record<string, unknown>) => {
      pendingUpdate = row;
      return query;
    }),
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
          data: leadFound
            ? {
                id: leadId,
                name: "Taylor",
                email: "taylor@example.com",
                company: "Taylor Co",
                source: "website",
                message: "We need a website redesign.",
              }
            : null,
          error: null,
        };
      }
      if (table === "organization_profiles") {
        return { data: null, error: null };
      }
      if (table === "lead_qualifications") {
        return {
          data: {
            status: "completed",
            summary: "The lead asked about a website redesign.",
            recommended_action: "Ask about scope and timeline.",
            missing_information: ["Budget"],
          },
          error: null,
        };
      }
      if (table === "email_drafts") {
        const match = drafts.find((draft) => {
          return Object.entries(filters).every(
            ([column, value]) => draft[column] === value,
          );
        });
        if (pendingUpdate && match) {
          Object.assign(match, pendingUpdate, {
            updated_at: new Date().toISOString(),
          });
        }
        return { data: match ?? null, error: null };
      }
      return { data: null, error: null };
    }),
    single: vi.fn(async () => {
      if (table === "email_drafts" && pendingInsert) {
        return { data: drafts[0], error: null };
      }
      return { data: null, error: { message: "missing", code: "PGRST116" } };
    }),
    then: undefined as unknown,
  };

  Object.assign(query, {
    then(
      resolve: (value: { data: unknown; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) {
      if (table === "email_drafts" && !pendingInsert && !pendingUpdate) {
        const rows = drafts.filter((draft) =>
          Object.entries(filters).every(
            ([column, value]) => draft[column] === value,
          ),
        );
        return Promise.resolve({ data: rows, error: null }).then(
          resolve,
          reject,
        );
      }
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    },
  });

  return query;
}

describe("email draft service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leadFound = true;
    drafts = [];
    usageInsert = vi.fn(async () => ({ data: null, error: null }));
    leadFilter = vi.fn();
    provider = {
      name: "openai",
      model: "gpt-4.1-mini",
      generateText: vi.fn().mockResolvedValue({
        text: JSON.stringify(validOutput),
        provider: "openai",
        model: "gpt-4.1-mini",
        inputTokens: 140,
        outputTokens: 90,
      }),
    };
    mocks.getOrganizationContext.mockResolvedValue({
      userId,
      userEmail: "member@example.test",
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

  it("creates a validated draft and records token usage", async () => {
    const draft = await generateEmailDraft({
      leadId,
      tone: "professional",
      objective: "answer_inquiry",
    });

    expect(draft.status).toBe("draft");
    expect(draft.subject).toBe(validOutput.subject);
    expect(draft.created_by).toBe(userId);
    expect(provider.generateText).toHaveBeenCalledWith(
      expect.objectContaining({
        responseFormat: "json",
        maxOutputTokens: 1200,
        timeoutMs: 25_000,
      }),
    );
    expect(usageInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        organization_id: organizationId,
        lead_id: leadId,
        provider: "openai",
        input_tokens: 140,
        output_tokens: 90,
        status: "succeeded",
      }),
    );
  });

  it("refuses leads outside the resolved organization before calling AI", async () => {
    leadFound = false;

    await expect(
      generateEmailDraft({
        leadId,
        tone: "professional",
        objective: "answer_inquiry",
      }),
    ).rejects.toMatchObject({ code: "LEAD_NOT_FOUND" });
    expect(leadFilter).toHaveBeenCalledWith("organization_id", organizationId);
    expect(mocks.getAIProvider).not.toHaveBeenCalled();
  });

  it("edits a draft and invalidates approval when content changes", async () => {
    drafts = [
      makeDraft({
        status: "approved",
        approved_by: userId,
        approved_at: new Date().toISOString(),
      }),
    ];

    const edited = await editEmailDraft({
      draftId,
      subject: "Updated subject",
      body: "Updated body for the lead.",
      tone: "friendly",
      objective: "follow_up",
    });

    expect(edited.status).toBe("draft");
    expect(edited.approved_by).toBeNull();
    expect(edited.subject).toBe("Updated subject");
  });

  it("regenerates an existing draft without marking it sent", async () => {
    drafts = [makeDraft({ status: "rejected", rejected_by: userId })];

    const regenerated = await regenerateEmailDraft({
      draftId,
      leadId,
      tone: "professional",
      objective: "answer_inquiry",
    });

    expect(regenerated.status).toBe("draft");
    expect(regenerated.subject).toBe(validOutput.subject);
    expect(regenerated.rejected_by).toBeNull();
  });

  it("approves a draft without sending email", async () => {
    drafts = [makeDraft()];

    const approved = await approveEmailDraft(draftId);

    expect(approved.status).toBe("approved");
    expect(approved.approved_by).toBe(userId);
    expect(approved.status).not.toBe("sent");
  });

  it("rejects a draft and keeps it unsent", async () => {
    drafts = [makeDraft()];

    const rejected = await rejectEmailDraft(draftId);

    expect(rejected.status).toBe("rejected");
    expect(rejected.rejected_by).toBe(userId);
  });

  it("does not approve a rejected draft", async () => {
    drafts = [
      makeDraft({
        status: "rejected",
        rejected_by: userId,
        rejected_at: new Date().toISOString(),
      }),
    ];

    await expect(approveEmailDraft(draftId)).rejects.toMatchObject({
      code: "EMAIL_DRAFT_REJECTED",
    });
  });

  it("hides drafts that belong to another organization", async () => {
    drafts = [makeDraft({ organization_id: otherOrganizationId })];

    await expect(approveEmailDraft(draftId)).rejects.toMatchObject({
      code: "EMAIL_DRAFT_NOT_FOUND",
    });
  });

  it("records provider failures without creating a draft", async () => {
    provider.generateText.mockRejectedValue({
      name: "RateLimitError",
      status: 429,
    });

    await expect(
      generateEmailDraft({
        leadId,
        tone: "professional",
        objective: "answer_inquiry",
      }),
    ).rejects.toBeInstanceOf(AppError);
    expect(drafts).toHaveLength(0);
    expect(usageInsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: "rate_limited" }),
    );
  });

  it("rejects invented prices before persisting a draft", async () => {
    provider.generateText.mockResolvedValue({
      text: JSON.stringify({
        ...validOutput,
        email_body: "We can complete this for $4,500.",
      }),
      provider: "openai",
      model: "gpt-4.1-mini",
      inputTokens: 100,
      outputTokens: 40,
    });

    await expect(
      generateEmailDraft({
        leadId,
        tone: "professional",
        objective: "answer_inquiry",
      }),
    ).rejects.toMatchObject({ code: "EMAIL_DRAFT_INVALID_OUTPUT" });
    expect(drafts).toHaveLength(0);
    expect(usageInsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: "invalid_output" }),
    );
  });
});
