import { z } from "zod";

export const qualificationOutputSchema = z
  .object({
    temperature: z.enum(["hot", "warm", "cold"]),
    score: z.number().int().min(0).max(100),
    intent: z.string().trim().min(1).max(280),
    urgency: z.enum(["low", "medium", "high"]),
    budget_signal: z.enum(["unknown", "low", "medium", "high"]),
    fit: z.enum(["poor", "moderate", "good", "excellent"]),
    summary: z.string().trim().min(1).max(600),
    positive_signals: z.array(z.string().trim().min(1).max(240)).max(6),
    negative_signals: z.array(z.string().trim().min(1).max(240)).max(6),
    missing_information: z.array(z.string().trim().min(1).max(240)).max(8),
    recommended_action: z.string().trim().min(1).max(400),
    reasoning: z.string().trim().min(1).max(800),
  })
  .strict();

export type QualificationOutput = z.infer<typeof qualificationOutputSchema>;
