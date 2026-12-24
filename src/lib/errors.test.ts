import { describe, expect, it } from "vitest";
import { AppError, normalizeError } from "./errors";

describe("normalizeError", () => {
  it("preserves application errors", () => {
    const error = new AppError("Not found", "NOT_FOUND", 404);

    expect(normalizeError(error)).toBe(error);
  });

  it("does not expose unknown error details", () => {
    const error = normalizeError(new Error("sensitive upstream response"));

    expect(error).toMatchObject({
      message: "An unexpected error occurred.",
      code: "INTERNAL_ERROR",
      statusCode: 500,
    });
  });
});
