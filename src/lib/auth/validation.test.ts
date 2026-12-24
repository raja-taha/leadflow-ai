import { describe, expect, it } from "vitest";
import { loginSchema, registrationSchema } from "./validation";

describe("authentication validation", () => {
  it("accepts registration details and normalizes the email address", () => {
    const result = registrationSchema.safeParse({
      fullName: "  Alex Agency  ",
      email: "  ALEX@example.com ",
      password: "A-strong-password-123",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toMatchObject({
        fullName: "Alex Agency",
        email: "alex@example.com",
      });
    }
  });

  it("rejects short passwords and malformed registration emails", () => {
    expect(
      registrationSchema.safeParse({
        fullName: "Alex",
        email: "not-an-email",
        password: "short",
      }).success,
    ).toBe(false);
  });

  it("accepts a login password independently of the registration policy", () => {
    expect(
      loginSchema.safeParse({
        email: "user@example.com",
        password: "existing-password",
      }).success,
    ).toBe(true);
  });

  it("rejects malformed login details", () => {
    expect(
      loginSchema.safeParse({ email: "invalid", password: "" }).success,
    ).toBe(false);
  });
});
