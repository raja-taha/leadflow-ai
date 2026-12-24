import "server-only";

import { getServerEnv } from "@/lib/env";
import { createOpenAIProvider } from "@/lib/ai/providers/openai";
import type { AIProvider, AIProviderName } from "@/lib/ai/types";

const providerFactories: Record<AIProviderName, () => AIProvider> = {
  openai: createOpenAIProvider,
};

export function getAIProvider(): AIProvider {
  const { AI_PROVIDER } = getServerEnv();
  return providerFactories[AI_PROVIDER]();
}

export type {
  AIProvider,
  AIProviderName,
  GenerateTextInput,
  GenerateTextResult,
} from "@/lib/ai/types";
