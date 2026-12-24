import { describe, expect, it } from "vitest";
import {
  leadMutationSchema,
  leadUpdateSchema,
  parseLeadListQuery,
  sanitizeLeadSearchTerm,
} from "./lead.validation";

describe("lead validation", () => {
  const validLead = {
    name: "Jordan Lee",
    email: "JORDAN@example.com",
    phone: "",
    company: "",
    source: "",
    message: "",
    status: "new",
    temperature: "warm",
    assigned_to: "",
  };

  it("accepts a lead and normalizes optional fields and email", () => {
    expect(leadMutationSchema.parse(validLead)).toMatchObject({
      name: "Jordan Lee",
      email: "jordan@example.com",
      phone: null,
      company: null,
      status: "new",
      temperature: "warm",
      assigned_to: null,
    });
  });

  it("rejects malformed email addresses", () => {
    expect(
      leadMutationSchema.safeParse({ ...validLead, email: "not-an-email" })
        .success,
    ).toBe(false);
  });

  it("rejects unsupported lead statuses", () => {
    expect(
      leadMutationSchema.safeParse({ ...validLead, status: "pending" }).success,
    ).toBe(false);
  });

  it("rejects unsupported temperatures", () => {
    expect(
      leadMutationSchema.safeParse({ ...validLead, temperature: "medium" })
        .success,
    ).toBe(false);
  });

  it("requires a valid ID for updates", () => {
    expect(
      leadUpdateSchema.safeParse({ ...validLead, leadId: "invalid" }).success,
    ).toBe(false);
  });
});

describe("lead list query", () => {
  it("applies safe defaults and accepts combined search and filter parameters", () => {
    expect(
      parseLeadListQuery({
        q: "Jordan Lee",
        status: "qualified",
        temperature: "hot",
        assignee: "unassigned",
        sortBy: "name",
        direction: "asc",
        page: "3",
      }),
    ).toEqual({
      q: "Jordan Lee",
      status: "qualified",
      temperature: "hot",
      assignee: "unassigned",
      sortBy: "name",
      direction: "asc",
      page: 3,
    });
  });

  it("rejects invalid filters instead of silently ignoring them", () => {
    expect(() => parseLeadListQuery({ status: "unknown" })).toThrow(
      "filters are invalid",
    );
  });

  it("removes filter grammar characters from search input", () => {
    expect(sanitizeLeadSearchTerm("smith, (x) | *")).toBe("smith x");
  });
});
