export interface GenerateTextInput {
  systemPrompt: string;
  userPrompt: string;
  maxOutputTokens?: number;
}

export interface AIProvider {
  generateText(input: GenerateTextInput): Promise<string>;
}

export type AIProviderName = "openai";
