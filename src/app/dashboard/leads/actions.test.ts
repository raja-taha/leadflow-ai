import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createLead: vi.fn(),
  deleteLead: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
  scheduleLeadQualification: vi.fn(),
  updateLead: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/services/lead.service", () => ({
  createLead: mocks.createLead,
  deleteLead: mocks.deleteLead,
  updateLead: mocks.updateLead,
}));
vi.mock("@/services/qualification.scheduler", () => ({
  scheduleLeadQualification: mocks.scheduleLeadQualification,
}));
vi.mock("@/services/qualification.service", () => ({
  getLeadQualification: vi.fn(),
  qualifyLead: vi.fn(),
}));

import { createLeadAction } from "./actions";

describe("create lead action qualification scheduling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createLead.mockResolvedValue({ id: "lead-created" });
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`redirect:${path}`);
    });
  });

  it("creates and redirects without waiting for the scheduled AI request", async () => {
    const formData = new FormData();
    formData.set("name", "Taylor");
    formData.set("email", "taylor@example.com");
    formData.set("phone", "");
    formData.set("company", "");
    formData.set("source", "");
    formData.set("message", "");
    formData.set("assigned_to", "");
    formData.set("status", "new");
    formData.set("temperature", "warm");

    await expect(createLeadAction({}, formData)).rejects.toThrow(
      "redirect:/dashboard/leads/lead-created",
    );

    expect(mocks.createLead).toHaveBeenCalledOnce();
    expect(mocks.scheduleLeadQualification).toHaveBeenCalledWith(
      "lead-created",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard/leads");
  });
});
