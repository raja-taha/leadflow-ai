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

import { AuthenticationRequiredError } from "@/lib/security/organization-context-core";
import { createLead, getLeadOverview } from "./lead.service";

const organizationA = "10000000-0000-4000-8000-000000000001";
const organizationB = "20000000-0000-4000-8000-000000000002";
const userId = "30000000-0000-4000-8000-000000000003";
const stats = {
  total_leads: 0,
  new_leads: 0,
  qualified_leads: 0,
  converted_leads: 0,
  hot_leads: 0,
};

function createLeadQuery(result: {
  data: unknown;
  count?: number;
  error: null;
}) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    or: vi.fn(() => query),
    is: vi.fn(() => query),
    order: vi.fn(() => query),
    range: vi.fn(async () => result),
  };
  return query;
}

describe("lead service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationContext.mockResolvedValue({
      userId,
      userEmail: "owner@example.test",
      organizationId: organizationA,
      organizationName: "Organization A",
      organizationSlug: "organization-a",
      role: "owner",
    });
  });

  it("scopes list, statistics, and assignment filters to the resolved organization", async () => {
    const query = createLeadQuery({ data: [], count: 0, error: null });
    const rpc = vi.fn((name: string) => {
      if (name === "get_lead_stats") {
        return Promise.resolve({ data: [stats], error: null });
      }
      return Promise.resolve({ data: [], error: null });
    });
    mocks.createSupabaseServerClient.mockResolvedValue({
      from: vi.fn(() => query),
      rpc,
    });

    const result = await getLeadOverview({
      q: "Jordan, (Lee)",
      status: "qualified",
      temperature: "hot",
      assignee: userId,
      sortBy: "name",
      direction: "asc",
      page: 2,
    });

    expect(result.totalCount).toBe(0);
    expect(query.eq).toHaveBeenCalledWith("organization_id", organizationA);
    expect(query.eq).toHaveBeenCalledWith("status", "qualified");
    expect(query.eq).toHaveBeenCalledWith("temperature", "hot");
    expect(query.eq).toHaveBeenCalledWith("assigned_to", userId);
    expect(query.or).toHaveBeenCalledWith(
      "name.ilike.%Jordan Lee%,email.ilike.%Jordan Lee%,company.ilike.%Jordan Lee%,source.ilike.%Jordan Lee%",
    );
    expect(query.range).toHaveBeenCalledWith(20, 39);
    expect(rpc).toHaveBeenCalledWith("get_lead_stats", {
      p_organization_id: organizationA,
    });
  });

  it("ignores a browser-supplied organization ID when creating a lead", async () => {
    const insertBuilder = {
      insert: vi.fn((value: unknown) => {
        insertedLead = value;
        return insertBuilder;
      }),
      select: vi.fn(() => insertBuilder),
      single: vi.fn(async () => ({
        data: { id: "40000000-0000-4000-8000-000000000004" },
        error: null,
      })),
    };
    let insertedLead: unknown;
    mocks.createSupabaseServerClient.mockResolvedValue({
      from: vi.fn(() => insertBuilder),
    });

    await createLead({
      name: "Jordan Lee",
      email: "jordan@example.test",
      phone: "",
      company: "",
      source: "",
      message: "",
      status: "new",
      temperature: "warm",
      assigned_to: "",
      organization_id: organizationB,
    });

    expect(insertedLead).toMatchObject({
      organization_id: organizationA,
      name: "Jordan Lee",
    });
    expect(insertedLead).not.toHaveProperty("organization_id", organizationB);
  });

  it("rejects unauthorized service requests before accessing Supabase", async () => {
    mocks.getOrganizationContext.mockRejectedValue(
      new AuthenticationRequiredError(),
    );

    await expect(
      getLeadOverview({
        q: "",
        sortBy: "created_at",
        direction: "desc",
        page: 1,
      }),
    ).rejects.toBeInstanceOf(AuthenticationRequiredError);
    expect(mocks.createSupabaseServerClient).not.toHaveBeenCalled();
  });
});
