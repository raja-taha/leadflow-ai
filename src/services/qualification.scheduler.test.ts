import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  qualifyLead: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/services/qualification.service", () => ({
  qualifyLead: mocks.qualifyLead,
}));

import { scheduleLeadQualification } from "./qualification.scheduler";

describe("qualification scheduler", () => {
  let backgroundTask: (() => Promise<void>) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    backgroundTask = undefined;
    mocks.after.mockImplementation((callback: () => Promise<void>) => {
      backgroundTask = callback;
    });
  });

  it("schedules qualification after the lead action without awaiting the AI call", () => {
    scheduleLeadQualification("lead-123");

    expect(mocks.after).toHaveBeenCalledTimes(1);
    expect(mocks.qualifyLead).not.toHaveBeenCalled();
    expect(backgroundTask).toBeTypeOf("function");
  });

  it("contains provider failures and still revalidates the lead detail page", async () => {
    mocks.qualifyLead.mockRejectedValue(new Error("provider unavailable"));
    scheduleLeadQualification("lead-123");

    await backgroundTask?.();

    expect(mocks.qualifyLead).toHaveBeenCalledWith("lead-123");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/dashboard/leads/lead-123",
    );
  });
});
