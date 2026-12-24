import { describe, expect, it } from "vitest";
import { validateServerEnv } from "./env";

describe("validateServerEnv", () => {
  it("validates the required settings and supplies the default model", () => {
    const env = validateServerEnv({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "unit-test-public-key",
      OPENAI_API_KEY: "unit-test-api-key",
    });

    expect(env.AI_PROVIDER).toBe("openai");
    expect(env.OPENAI_MODEL).toBe("gpt-4.1-mini");
  });

  it("rejects unsupported AI providers", () => {
    expect(() =>
      validateServerEnv({
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_ANON_KEY: "unit-test-public-key",
        AI_PROVIDER: "unsupported",
        OPENAI_API_KEY: "unit-test-api-key",
      }),
    ).toThrow("AI_PROVIDER");
  });

  it("reports missing variable names without including their values", () => {
    expect(() => validateServerEnv({})).toThrow(
      "SUPABASE_URL, SUPABASE_ANON_KEY, OPENAI_API_KEY",
    );
  });

  it("supports configuring a different OpenAI model", () => {
    const env = validateServerEnv({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "unit-test-public-key",
      OPENAI_API_KEY: "unit-test-api-key",
      OPENAI_MODEL: "configured-model",
    });

    expect(env.OPENAI_MODEL).toBe("configured-model");
  });
});
