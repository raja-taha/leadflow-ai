import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createOpenAIProvider: vi.fn(),
  getServerEnv: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getServerEnv: mocks.getServerEnv }));
vi.mock("@/lib/ai/providers/openai", () => ({
  createOpenAIProvider: mocks.createOpenAIProvider,
}));

import { getAIProvider } from "./index";

describe("getAIProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerEnv.mockReturnValue({ AI_PROVIDER: "openai" });
    mocks.createOpenAIProvider.mockReturnValue({
      name: "openai",
      model: "gpt-4.1-mini",
      generateText: vi.fn(),
    });
  });

  it("returns the configured provider through the shared factory", () => {
    const provider = getAIProvider();

    expect(mocks.createOpenAIProvider).toHaveBeenCalledOnce();
    expect(provider.name).toBe("openai");
    expect(provider.model).toBe("gpt-4.1-mini");
  });
});
