import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  assertGmailSyncCronSecret: vi.fn(),
  processGmailSyncJobs: vi.fn(),
}));

vi.mock("@/services/gmail-sync.service", () => ({
  assertGmailSyncCronSecret: mocks.assertGmailSyncCronSecret,
  processGmailSyncJobs: mocks.processGmailSyncJobs,
}));

import { AppError } from "@/lib/errors";
import { POST } from "./route";

describe("POST /api/internal/gmail/sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthorized cron invocations", async () => {
    mocks.assertGmailSyncCronSecret.mockImplementation(() => {
      throw new AppError("Unauthorized.", "GMAIL_SYNC_CRON_UNAUTHORIZED", 401);
    });
    const response = await POST(
      new Request("http://localhost/api/internal/gmail/sync", {
        method: "POST",
      }),
    );
    expect(response.status).toBe(401);
    expect(mocks.processGmailSyncJobs).not.toHaveBeenCalled();
  });

  it("returns processing totals after a valid secret", async () => {
    mocks.assertGmailSyncCronSecret.mockReturnValue(undefined);
    mocks.processGmailSyncJobs.mockResolvedValue({
      connectionsProcessed: 1,
      failures: 0,
    });
    const response = await POST(
      new Request("http://localhost/api/internal/gmail/sync", {
        method: "POST",
        headers: { authorization: "Bearer secret" },
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      connectionsProcessed: 1,
      failures: 0,
    });
  });
});
