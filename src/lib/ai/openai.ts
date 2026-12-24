import "server-only";

import OpenAI from "openai";
import { getServerEnv } from "@/lib/env";

let client: OpenAI | undefined;

export function getOpenAIClient(): OpenAI {
  if (!client) {
    const env = getServerEnv();
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY, maxRetries: 2, timeout: 30_000 });
  }

  return client;
}

export function getOpenAIModel(): string {
  return getServerEnv().OPENAI_MODEL;
}
