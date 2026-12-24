import { describe, expect, it } from "vitest";
import {
  assertCanDeleteLead,
  assertLeadAssigneeIsMember,
} from "./lead.authorization";

describe("lead authorization checks", () => {
  it("allows assignment only to a member of the active organization", () => {
    expect(() =>
      assertLeadAssigneeIsMember("member-a", ["member-a", "member-b"]),
    ).not.toThrow();
    expect(() =>
      assertLeadAssigneeIsMember("member-outside-org", ["member-a"]),
    ).toThrow("active organization");
    expect(() => assertLeadAssigneeIsMember(null, [])).not.toThrow();
  });

  it("allows lead deletion only for owner and admin roles", () => {
    expect(() => assertCanDeleteLead("owner")).not.toThrow();
    expect(() => assertCanDeleteLead("admin")).not.toThrow();
    expect(() => assertCanDeleteLead("member")).toThrow(
      "owners and admins can delete",
    );
  });
});
