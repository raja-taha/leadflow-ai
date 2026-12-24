import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  getOrganizationContext: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("@/lib/supabase/service", () => ({
  createSupabaseServiceClient: vi.fn(),
}));
vi.mock("@/lib/security/organization-context", () => ({
  getOrganizationContext: mocks.getOrganizationContext,
}));

import { listLeadInboundEmails } from "./inbound-email.service";

const organizationId = "10000000-0000-4000-8000-000000000001";
const otherOrganizationId = "10000000-0000-4000-8000-000000000099";
const leadId = "20000000-0000-4000-8000-000000000002";

describe("inbound email service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationContext.mockResolvedValue({
      userId: "30000000-0000-4000-8000-000000000003",
      organizationId,
      role: "member",
    });
  });

  it("lists inbound emails only for the active organization", async () => {
    const filters: Record<string, string> = {};
    const leadQuery = {
      select: () => leadQuery,
      eq: (column: string, value: string) => {
        filters[`leads.${column}`] = value;
        return leadQuery;
      },
      maybeSingle: async () => ({
        data: { id: leadId, email: "lead@example.test" },
        error: null,
      }),
    };
    const inboundQuery = {
      select: () => inboundQuery,
      eq: (column: string, value: string) => {
        filters[`inbound_emails.${column}`] = value;
        return inboundQuery;
      },
      order: async () => ({ data: [], error: null }),
    };
    mocks.createSupabaseServerClient.mockResolvedValue({
      from: (table: string) => (table === "leads" ? leadQuery : inboundQuery),
    });

    await expect(listLeadInboundEmails(leadId)).resolves.toEqual([]);
    expect(filters["leads.organization_id"]).toBe(organizationId);
    expect(filters["inbound_emails.organization_id"]).toBe(organizationId);
    expect(filters["inbound_emails.organization_id"]).not.toBe(
      otherOrganizationId,
    );
  });
});
