import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  getOrganizationContext: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("@/lib/security/organization-context", () => ({
  getOrganizationContext: mocks.getOrganizationContext,
}));

import { AppError } from "@/lib/errors";
import {
  getOrganizationProfile,
  updateOrganizationProfile,
} from "./organization-profile.service";

const organizationId = "10000000-0000-4000-8000-000000000001";

describe("organization profile service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationContext.mockResolvedValue({
      userId: "user-a",
      userEmail: "owner@example.test",
      organizationId,
      organizationName: "Org A",
      organizationSlug: "org-a",
      role: "owner",
    });
  });

  it("returns an empty profile instead of inventing agency details", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue({
      from() {
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({ data: null, error: null }),
        };
        return query;
      },
    });

    await expect(getOrganizationProfile()).resolves.toMatchObject({
      organizationId,
      businessName: null,
      servicesOffered: null,
    });
  });

  it("prevents members from updating the agency profile", async () => {
    mocks.getOrganizationContext.mockResolvedValue({
      userId: "user-b",
      userEmail: "member@example.test",
      organizationId,
      organizationName: "Org A",
      organizationSlug: "org-a",
      role: "member",
    });

    await expect(
      updateOrganizationProfile({
        businessName: "Northshore Studio",
        businessDescription: "",
        websiteUrl: "",
        servicesOffered: "",
        targetAudience: "",
        emailSignature: "",
        defaultEmailTone: "",
      }),
    ).rejects.toBeInstanceOf(AppError);
    expect(mocks.createSupabaseServerClient).not.toHaveBeenCalled();
  });
});
