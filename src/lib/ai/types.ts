export interface GenerateTextInput {
  systemPrompt: string;
  userPrompt: string;
  maxOutputTokens?: number;
  responseFormat?: "text" | "json";
  timeoutMs?: number;
}

export interface GenerateTextResult {
  text: string;
  provider: AIProviderName;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface AIProvider {
  readonly name: AIProviderName;
  readonly model: string;
  generateText(input: GenerateTextInput): Promise<GenerateTextResult>;
}

export type AIProviderName = "openai";
