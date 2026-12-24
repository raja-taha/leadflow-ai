import { describe, expect, it } from "vitest";
import {
  collectMissingInformationWarnings,
  emailDraftOutputSchema,
  findInventedBusinessClaims,
} from "./email-draft.validation";

const validOutput = {
  subject: "Re: Website redesign inquiry",
  email_body:
    "Hi Taylor,\n\nThanks for asking about a website redesign. Could you share the pages you want to update?\n\nBest regards",
  tone: "professional" as const,
  objective: "request_missing_information" as const,
  personalization_notes: ["The inquiry asks about a website redesign."],
  missing_information_warnings: ["Budget was not provided."],
};

describe("email draft output validation", () => {
  it("accepts a structured personalized draft", () => {
    expect(emailDraftOutputSchema.parse(validOutput)).toEqual(validOutput);
  });

  it("rejects extra fields and unsupported tones", () => {
    expect(
      emailDraftOutputSchema.safeParse({ ...validOutput, extra: true }).success,
    ).toBe(false);
    expect(
      emailDraftOutputSchema.safeParse({ ...validOutput, tone: "casual" })
        .success,
    ).toBe(false);
  });
});

describe("missing information warnings", () => {
  it("flags absent inquiry, qualification, and agency facts", () => {
    const warnings = collectMissingInformationWarnings({
      lead: {
        name: "Taylor",
        email: "taylor@example.com",
        company: null,
        source: "website",
        message: null,
      },
      profile: {
        businessName: null,
        businessDescription: null,
        websiteUrl: null,
        servicesOffered: null,
        targetAudience: null,
        emailSignature: null,
      },
      qualification: null,
    });

    expect(warnings.join(" ")).toMatch(/inquiry message is missing/i);
    expect(warnings.join(" ")).toMatch(/qualification/i);
    expect(warnings.join(" ")).toMatch(/business name/i);
    expect(warnings.join(" ")).toMatch(/Services offered/i);
  });
});

describe("invented business details", () => {
  it("allows facts that already appear in the source material", () => {
    expect(
      findInventedBusinessClaims(validOutput, "Website redesign inquiry"),
    ).toEqual([]);
  });

  it("detects prices, guarantees, timelines, and meeting times that were not supplied", () => {
    const claims = findInventedBusinessClaims(
      {
        subject: "Project proposal",
        email_body:
          "We can start within 2 weeks for $4,500. I guarantee results and I am available at 3pm.",
      },
      "We need a new website.",
    );

    expect(claims.some((claim) => claim.includes("price"))).toBe(true);
    expect(claims.some((claim) => claim.includes("guarantee"))).toBe(true);
    expect(claims.some((claim) => claim.includes("timeline"))).toBe(true);
    expect(claims.some((claim) => claim.includes("meeting"))).toBe(true);
  });
});
