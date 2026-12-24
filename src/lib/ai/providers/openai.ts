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
  const model = getAIEnv().OPENAI_MODEL;

  return {
    name: "openai",
    model,
    async generateText({
      systemPrompt,
      userPrompt,
      maxOutputTokens,
      responseFormat = "text",
      timeoutMs = 30_000,
    }) {
      const response = await getOpenAIClient().chat.completions.create(
        {
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          max_tokens: maxOutputTokens ?? 512,
          ...(responseFormat === "json"
            ? { response_format: { type: "json_object" as const } }
            : {}),
        },
        {
          maxRetries: 0,
          timeout: timeoutMs,
        },
      );
      const content = response.choices[0]?.message.content;

      if (content === null || content === undefined) {
        throw new Error("OpenAI returned no text content.");
      }

      return {
        text: content,
        provider: "openai",
        model: response.model,
        inputTokens: response.usage?.prompt_tokens ?? null,
        outputTokens: response.usage?.completion_tokens ?? null,
      };
    },
  };
}
