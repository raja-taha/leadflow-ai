import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  createSupabaseServiceClient: vi.fn(),
  getAIProvider: vi.fn(),
  getOrganizationContext: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai", () => ({ getAIProvider: mocks.getAIProvider }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("@/lib/supabase/service", () => ({
  createSupabaseServiceClient: mocks.createSupabaseServiceClient,
}));
vi.mock("@/lib/security/organization-context", () => ({
  getOrganizationContext: mocks.getOrganizationContext,
}));

import { AppError } from "@/lib/errors";
import { getLeadQualification, qualifyLead } from "./qualification.service";

const organizationId = "10000000-0000-4000-8000-000000000001";
const leadId = "20000000-0000-4000-8000-000000000002";
const qualificationId = "30000000-0000-4000-8000-000000000003";
const validOutput = {
  temperature: "hot",
  score: 82,
  intent: "The lead requests a project discussion.",
  urgency: "high",
  budget_signal: "unknown",
  fit: "good",
  summary: "The inquiry describes a specific project need.",
  positive_signals: ["The lead asks to discuss next steps."],
  negative_signals: [],
  missing_information: ["Budget"],
  recommended_action: "Arrange a discovery call and ask about budget.",
  reasoning: "The inquiry requests a discussion but does not state a budget.",
};

let latest: Record<string, unknown> | null;
let leadTemperature: string;
let leadFilter: (column: string, value: string) => void;
let leadFound: boolean;
let usageInsert: ReturnType<typeof vi.fn>;
let completionError: { message: string; code: string } | null;
let attemptInsertError: { message: string; code: string } | null;
let provider: {
  name: "openai";
  model: string;
  generateText: ReturnType<typeof vi.fn>;
};

function makePendingAttempt() {
  const createdAt = new Date().toISOString();
  return {
    id: qualificationId,
    organization_id: organizationId,
    lead_id: leadId,
    status: "pending",
    score: null,
    temperature: null,
    intent: null,
    urgency: null,
    budget_signal: null,
    fit: null,
    summary: null,
    positive_signals: [],
    negative_signals: [],
    missing_information: [],
    recommended_action: null,
    reasoning: null,
    model: null,
    error_code: null,
    created_at: createdAt,
    updated_at: createdAt,
  };
}

function createSupabaseMock() {
  return {
    from(table: string) {
      if (table === "leads") {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn((column: string, value: string) => {
            if (column === "organization_id") {
              leadFilter(column, value);
            }
            return query;
          }),
          maybeSingle: vi.fn(async () => ({
            data: leadFound
              ? {
                  id: leadId,
                  created_at: new Date().toISOString(),
                  company: null,
                  source: "website",
                  message: "We need help launching a new website.",
                }
              : null,
            error: null,
          })),
        };
        return query;
      }

      if (table === "lead_qualifications") {
        let insertError: { message: string; code: string } | null = null;
        const insertBuilder = {
          insert: vi.fn((row: Record<string, unknown>) => {
            if (latest?.status === "pending") {
              insertError = {
                message: "duplicate pending qualification",
                code: "23505",
              };
            } else if (attemptInsertError) {
              insertError = attemptInsertError;
            } else {
              latest = { ...makePendingAttempt(), ...row };
            }
            return insertBuilder;
          }),
          select: vi.fn(() => insertBuilder),
          single: vi.fn(async () => ({
            data: insertError ? null : latest,
            error: insertError,
          })),
          eq: vi.fn(() => insertBuilder),
          order: vi.fn(() => insertBuilder),
          limit: vi.fn(() => insertBuilder),
          maybeSingle: vi.fn(async () => ({ data: latest, error: null })),
        };
        return insertBuilder;
      }

      return {
        insert: usageInsert,
      };
    },
    async rpc(name: string, args: Record<string, unknown>) {
      if (name === "fail_lead_qualification") {
        if (latest) {
          latest = {
            ...latest,
            status: "failed",
            error_code: args.p_error_code,
          };
        }
        return { data: true, error: null };
      }
      if (completionError) {
        return { data: null, error: completionError };
      }
      if (latest) {
        latest = {
          ...latest,
          ...Object.fromEntries(
            Object.entries(args).map(([key, value]) => [
              key.replace(/^p_/, ""),
              value,
            ]),
          ),
          status: "completed",
          updated_at: new Date().toISOString(),
        };
        leadTemperature = String(args.p_temperature);
      }
      return { data: true, error: null };
    },
  };
}

describe("qualification service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    latest = null;
    leadTemperature = "warm";
    completionError = null;
    attemptInsertError = null;
    leadFilter = vi.fn();
    leadFound = true;
    usageInsert = vi.fn(async () => ({ data: null, error: null }));
    provider = {
      name: "openai",
      model: "gpt-4.1-mini",
      generateText: vi.fn().mockResolvedValue({
        text: JSON.stringify(validOutput),
        provider: "openai",
        model: "gpt-4.1-mini",
        inputTokens: 120,
        outputTokens: 80,
      }),
    };
    mocks.getOrganizationContext.mockResolvedValue({
      userId: "user-a",
      userEmail: "member@example.test",
      organizationId,
      organizationName: "Org A",
      organizationSlug: "org-a",
      role: "member",
    });
    mocks.getAIProvider.mockReturnValue(provider);
    const supabase = createSupabaseMock();
    mocks.createSupabaseServerClient.mockResolvedValue(supabase);
    mocks.createSupabaseServiceClient.mockReturnValue(supabase);
  });

  it("persists validated output, maps its temperature to the lead, and tracks tokens", async () => {
    const result = await qualifyLead(leadId);

    expect(result.status).toBe("completed");
    expect(result.score).toBe(82);
    expect(leadTemperature).toBe("hot");
    expect(provider.generateText).toHaveBeenCalledWith(
      expect.objectContaining({
        responseFormat: "json",
        maxOutputTokens: 900,
        timeoutMs: 25_000,
      }),
    );
    expect(usageInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        organization_id: organizationId,
        lead_id: leadId,
        provider: "openai",
        input_tokens: 120,
        output_tokens: 80,
        status: "succeeded",
      }),
    );
  });

  it("refuses leads outside the resolved organization before calling AI", async () => {
    leadFound = false;

    await expect(qualifyLead(leadId)).rejects.toMatchObject({
      code: "LEAD_NOT_FOUND",
    });
    expect(leadFilter).toHaveBeenCalledWith("organization_id", organizationId);
    expect(mocks.getAIProvider).not.toHaveBeenCalled();
  });

  it("records malformed model output as failed and does not persist a score", async () => {
    provider.generateText.mockResolvedValue({
      text: '{"score":101}',
      provider: "openai",
      model: "gpt-4.1-mini",
      inputTokens: 100,
      outputTokens: 20,
    });

    const result = await qualifyLead(leadId);

    expect(result.status).toBe("failed");
    expect(result.error_code).toBe("invalid_output");
    expect(usageInsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: "invalid_output" }),
    );
  });

  it("records provider rate limits and makes the attempt retryable", async () => {
    provider.generateText.mockRejectedValue({
      name: "RateLimitError",
      status: 429,
    });

    const result = await qualifyLead(leadId);

    expect(result.status).toBe("failed");
    expect(result.error_code).toBe("rate_limited");
    expect(usageInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        input_tokens: null,
        output_tokens: null,
        status: "rate_limited",
      }),
    );
  });

  it("persists configuration failures as retryable without recording a fake request", async () => {
    mocks.getAIProvider.mockImplementation(() => {
      throw new Error("Missing provider configuration.");
    });

    const result = await qualifyLead(leadId);

    expect(result.status).toBe("failed");
    expect(result.error_code).toBe("provider_error");
    expect(usageInsert).not.toHaveBeenCalled();
  });

  it("returns an active pending attempt instead of launching a duplicate request", async () => {
    latest = makePendingAttempt();

    const result = await qualifyLead(leadId);

    expect(result.status).toBe("pending");
    expect(provider.generateText).not.toHaveBeenCalled();
  });

  it("recovers an interrupted pending attempt and starts a fresh one", async () => {
    latest = {
      ...makePendingAttempt(),
      created_at: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
    };

    const result = await qualifyLead(leadId);

    expect(result.status).toBe("completed");
    expect(provider.generateText).toHaveBeenCalledTimes(1);
  });

  it("reports stale attempts as failed instead of leaving them pending in the UI", async () => {
    latest = {
      ...makePendingAttempt(),
      created_at: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
    };

    const state = await getLeadQualification(leadId);

    expect(state).toMatchObject({
      status: "failed",
      errorCode: "interrupted",
    });
  });

  it("uses the pending-row uniqueness guard for simultaneous requests", async () => {
    const results = await Promise.all([
      qualifyLead(leadId),
      qualifyLead(leadId),
    ]);

    expect(results).toHaveLength(2);
    expect(provider.generateText).toHaveBeenCalledTimes(1);
    expect(latest?.status).toBe("completed");
  });

  it("marks the qualification failed and surfaces persistence errors", async () => {
    completionError = { message: "database error", code: "XX000" };

    await expect(qualifyLead(leadId)).rejects.toBeInstanceOf(AppError);
    expect(latest).toMatchObject({
      status: "failed",
      error_code: "persistence_error",
    });
    expect(usageInsert).toHaveBeenCalledWith(
      expect.objectContaining({ status: "persistence_failed" }),
    );
  });
});
