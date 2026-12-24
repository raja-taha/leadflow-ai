import "server-only";

import OpenAI from "openai";
import { getAIEnv } from "@/lib/env";
import type { AIProvider } from "@/lib/ai/types";

let client: OpenAI | undefined;

function getOpenAIClient(): OpenAI {
  if (!client) {
    const env = getAIEnv();
    client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
      maxRetries: 2,
      timeout: 30_000,
    });
  }

  return client;
}

export function createOpenAIProvider(): AIProvider {
  return {
    async generateText({ systemPrompt, userPrompt, maxOutputTokens }) {
      const env = getAIEnv();
      const response = await getOpenAIClient().chat.completions.create({
        model: env.OPENAI_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        max_tokens: maxOutputTokens ?? 512,
      });
      const content = response.choices[0]?.message.content;

      if (content === null || content === undefined) {
        throw new Error("OpenAI returned no text content.");
      }

      return content;
    },
  };
}
