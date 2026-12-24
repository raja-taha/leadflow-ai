import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import {
  assertCanManageAgencyProfile,
  assertCanManageEmailDrafts,
} from "./email-draft.authorization";

describe("email draft authorization", () => {
  it("allows organization members to manage drafts", () => {
    expect(() => assertCanManageEmailDrafts("member")).not.toThrow();
    expect(() => assertCanManageEmailDrafts("admin")).not.toThrow();
  });

  it("blocks members from updating the agency profile", () => {
    expect(() => assertCanManageAgencyProfile("member")).toThrow(AppError);
    expect(() => assertCanManageAgencyProfile("owner")).not.toThrow();
  });
});
