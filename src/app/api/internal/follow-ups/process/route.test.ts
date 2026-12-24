import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  assertFollowupCronSecret: vi.fn(),
  processFollowupAutomation: vi.fn(),
}));

vi.mock("@/services/followup-automation.service", () => ({
  assertFollowupCronSecret: mocks.assertFollowupCronSecret,
  processFollowupAutomation: mocks.processFollowupAutomation,
}));

import { AppError } from "@/lib/errors";
import { POST } from "./route";

describe("POST /api/internal/follow-ups/process", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthorized cron invocations", async () => {
    mocks.assertFollowupCronSecret.mockImplementation(() => {
      throw new AppError("Unauthorized.", "FOLLOWUP_CRON_UNAUTHORIZED", 401);
    });

    const response = await POST(
      new Request("http://localhost/api/internal/follow-ups/process", {
        method: "POST",
      }),
    );

    expect(response.status).toBe(401);
    expect(mocks.processFollowupAutomation).not.toHaveBeenCalled();
  });

  it("returns processing totals after a valid secret", async () => {
    mocks.assertFollowupCronSecret.mockReturnValue(undefined);
    mocks.processFollowupAutomation.mockResolvedValue({
      organizationsProcessed: 1,
      recommendationsCreated: 0,
      recommendationsReused: 2,
      notificationsCreated: 1,
      skipped: 0,
      failures: 0,
    });

    const response = await POST(
      new Request("http://localhost/api/internal/follow-ups/process", {
        method: "POST",
        headers: { authorization: "Bearer test-secret-value" },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      recommendationsReused: 2,
    });
  });
});
