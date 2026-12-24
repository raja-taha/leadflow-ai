import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getFollowupCronEnv: vi.fn(),
  createSupabaseServiceClient: vi.fn(),
  getAIProvider: vi.fn(),
  createNotification: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  getFollowupCronEnv: mocks.getFollowupCronEnv,
}));
vi.mock("@/lib/supabase/service", () => ({
  createSupabaseServiceClient: mocks.createSupabaseServiceClient,
}));
vi.mock("@/lib/ai", () => ({ getAIProvider: mocks.getAIProvider }));
vi.mock("@/services/notification.service", () => ({
  createNotification: mocks.createNotification,
}));

import { AppError } from "@/lib/errors";
import {
  assertFollowupCronSecret,
  processFollowupAutomation,
} from "./followup-automation.service";

describe("follow-up automation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getFollowupCronEnv.mockReturnValue({
      FOLLOWUP_CRON_SECRET: "1234567890abcdef",
    });
  });

  it("rejects missing or incorrect cron secrets", () => {
    expect(() => assertFollowupCronSecret(null)).toThrow(AppError);
    expect(() => assertFollowupCronSecret("Bearer wrong-secret-value")).toThrow(
      AppError,
    );
    expect(() =>
      assertFollowupCronSecret("Bearer 1234567890abcdef"),
    ).not.toThrow();
  });

  it("reuses existing recommendations instead of creating duplicate tasks", async () => {
    const generateText = vi.fn();
    mocks.getAIProvider.mockReturnValue({ generateText });
    mocks.createSupabaseServiceClient.mockReturnValue({
      from(table: string) {
        const query = {
          select: () => query,
          insert: () => query,
          eq: () => query,
          in: () => query,
          order: () => query,
          limit: () => query,
          maybeSingle: async () => {
            if (table === "followup_recommendations") {
              return { data: { id: "existing" }, error: null };
            }
            if (table === "lead_qualifications") {
              return { data: null, error: null };
            }
            return { data: null, error: null };
          },
          then(resolve: (value: { data: unknown; error: null }) => unknown) {
            if (table === "organizations") {
              return Promise.resolve({
                data: [{ id: "org-a", timezone: "UTC" }],
                error: null,
              }).then(resolve);
            }
            if (table === "leads") {
              return Promise.resolve({
                data: [
                  {
                    id: "lead-a",
                    name: "Taylor",
                    company: null,
                    source: "website",
                    status: "new",
                    temperature: "warm",
                    message: "Hello",
                    created_at: "2026-12-24T00:00:00.000Z",
                    updated_at: "2026-12-24T00:00:00.000Z",
                  },
                ],
                error: null,
              }).then(resolve);
            }
            return Promise.resolve({ data: [], error: null }).then(resolve);
          },
        };
        return query;
      },
    });

    const first = await processFollowupAutomation();
    const second = await processFollowupAutomation();

    expect(first.recommendationsReused).toBe(1);
    expect(second.recommendationsReused).toBe(1);
    expect(generateText).not.toHaveBeenCalled();
  });
});
