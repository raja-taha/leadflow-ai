import { describe, expect, it } from "vitest";
import {
  AuthenticationRequiredError,
  OrganizationAccessDeniedError,
  OrganizationMembershipMissingError,
  resolveOrganizationMembership,
} from "./organization-context-core";

const organizationA = "10000000-0000-4000-8000-000000000001";
const organizationB = "20000000-0000-4000-8000-000000000002";
const userId = "30000000-0000-4000-8000-000000000003";

describe("resolveOrganizationMembership", () => {
  it("rejects unauthenticated callers", () => {
    expect(() => resolveOrganizationMembership(null, [])).toThrow(
      AuthenticationRequiredError,
    );
  });

  it("rejects users without organization memberships", () => {
    expect(() => resolveOrganizationMembership(userId, [])).toThrow(
      OrganizationMembershipMissingError,
    );
  });

  it("rejects a selected organization that the user does not belong to", () => {
    expect(() =>
      resolveOrganizationMembership(
        userId,
        [{ organization_id: organizationA, role: "member" }],
        organizationB,
      ),
    ).toThrow(OrganizationAccessDeniedError);
  });

  it("resolves the verified active membership and its role", () => {
    expect(
      resolveOrganizationMembership(
        userId,
        [
          { organization_id: organizationA, role: "member" },
          { organization_id: organizationB, role: "owner" },
        ],
        organizationB,
      ),
    ).toEqual({ organizationId: organizationB, role: "owner" });
  });

  it("rejects malformed organization selections", () => {
    expect(() =>
      resolveOrganizationMembership(
        userId,
        [{ organization_id: organizationA, role: "member" }],
        "not-a-uuid",
      ),
    ).toThrow(OrganizationAccessDeniedError);
  });
});
