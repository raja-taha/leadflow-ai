import { describe, expect, it } from "vitest";
import { qualificationOutputSchema } from "./qualification.validation";

const validOutput = {
  temperature: "warm",
  score: 55,
  intent: "The lead is exploring agency services.",
  urgency: "medium",
  budget_signal: "unknown",
  fit: "moderate",
  summary: "The inquiry asks about an agency's services.",
  positive_signals: ["Asked about available services."],
  negative_signals: [],
  missing_information: ["Budget", "Desired timeline"],
  recommended_action: "Ask about project scope and timeline.",
  reasoning: "The message asks about services but gives no project details.",
};

describe("qualification output validation", () => {
  it("accepts a bounded, evidence-based qualification result", () => {
    expect(qualificationOutputSchema.parse(validOutput)).toEqual(validOutput);
  });

  it("accepts both score boundaries and rejects out-of-range scores", () => {
    expect(
      qualificationOutputSchema.safeParse({ ...validOutput, score: 0 }).success,
    ).toBe(true);
    expect(
      qualificationOutputSchema.safeParse({ ...validOutput, score: 100 })
        .success,
    ).toBe(true);
    expect(
      qualificationOutputSchema.safeParse({ ...validOutput, score: -1 })
        .success,
    ).toBe(false);
    expect(
      qualificationOutputSchema.safeParse({ ...validOutput, score: 101 })
        .success,
    ).toBe(false);
  });

  it("rejects malformed, unsupported, or extra model fields", () => {
    expect(
      qualificationOutputSchema.safeParse({
        ...validOutput,
        temperature: "mild",
      }).success,
    ).toBe(false);
    expect(
      qualificationOutputSchema.safeParse({
        ...validOutput,
        score: 15.5,
      }).success,
    ).toBe(false);
    expect(
      qualificationOutputSchema.safeParse({
        ...validOutput,
        conversion_probability: 0.9,
      }).success,
    ).toBe(false);
  });
});
