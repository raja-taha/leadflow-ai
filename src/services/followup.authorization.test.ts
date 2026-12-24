import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import {
  assertCanDeleteFollowup,
  assertCanReopenFollowup,
  assertFollowupAssigneeIsMember,
} from "./followup.authorization";

describe("follow-up authorization", () => {
  it("rejects assignees outside the organization", () => {
    expect(() => assertFollowupAssigneeIsMember("user-b", ["user-a"])).toThrow(
      AppError,
    );
  });

  it("limits deletion to owners and admins", () => {
    expect(() => assertCanDeleteFollowup("member")).toThrow(AppError);
    expect(() => assertCanDeleteFollowup("admin")).not.toThrow();
  });

  it("allows reopening only completed or cancelled tasks", () => {
    expect(() => assertCanReopenFollowup("pending")).toThrow(AppError);
    expect(() => assertCanReopenFollowup("completed")).not.toThrow();
  });
});
