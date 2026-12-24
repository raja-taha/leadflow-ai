import { describe, expect, it } from "vitest";
import { validateServerEnv } from "./env";

describe("validateServerEnv", () => {
  it("validates the required settings and supplies the default model", () => {
    const env = validateServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "unit-test-public-key",
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
      OPENAI_API_KEY: "unit-test-api-key",
      SUPABASE_SERVICE_ROLE_KEY: "unit-test-service-role-key",
    });

    expect(env.AI_PROVIDER).toBe("openai");
    expect(env.OPENAI_MODEL).toBe("gpt-4.1-mini");
  });

  it("rejects unsupported AI providers", () => {
    expect(() =>
      validateServerEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "unit-test-public-key",
        NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
        AI_PROVIDER: "unsupported",
        OPENAI_API_KEY: "unit-test-api-key",
        SUPABASE_SERVICE_ROLE_KEY: "unit-test-service-role-key",
      }),
    ).toThrow("AI_PROVIDER");
  });

  it("reports missing variable names without including their values", () => {
    expect(() => validateServerEnv({})).toThrow(
      "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_SITE_URL, OPENAI_API_KEY, SUPABASE_SERVICE_ROLE_KEY",
    );
  });

  it("supports configuring a different OpenAI model", () => {
    const env = validateServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "unit-test-public-key",
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
      OPENAI_API_KEY: "unit-test-api-key",
      OPENAI_MODEL: "configured-model",
      SUPABASE_SERVICE_ROLE_KEY: "unit-test-service-role-key",
    });

    expect(env.OPENAI_MODEL).toBe("configured-model");
  });
});
