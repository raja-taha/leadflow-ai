import { z } from "zod";
import type {
  EmailDraftObjective,
  EmailDraftTone,
} from "@/lib/supabase/database.types";

export const emailDraftTones = [
  "professional",
  "friendly",
  "conversational",
  "persuasive",
  "formal",
] as const satisfies readonly EmailDraftTone[];

export const emailDraftObjectives = [
  "answer_inquiry",
  "request_missing_information",
  "schedule_discovery_call",
  "initial_project_discussion",
  "follow_up",
] as const satisfies readonly EmailDraftObjective[];

export const emailDraftIdSchema = z.string().uuid();

export const generateEmailDraftSchema = z.object({
  leadId: z.string().uuid(),
  tone: z.enum(emailDraftTones).optional(),
  objective: z.enum(emailDraftObjectives),
});

export const saveEmailDraftSchema = z.object({
  draftId: z.string().uuid(),
  subject: z.string().trim().min(1).max(998),
  body: z.string().trim().min(1).max(20_000),
  tone: z.enum(emailDraftTones),
  objective: z.enum(emailDraftObjectives),
});

const noteSchema = z.string().trim().min(1).max(240);

export const emailDraftOutputSchema = z
  .object({
    subject: z.string().trim().min(1).max(200),
    email_body: z.string().trim().min(1).max(8_000),
    tone: z.enum(emailDraftTones),
    objective: z.enum(emailDraftObjectives),
    personalization_notes: z.array(noteSchema).max(8),
    missing_information_warnings: z.array(noteSchema).max(12),
  })
  .strict();

export type EmailDraftOutput = z.infer<typeof emailDraftOutputSchema>;
export type GenerateEmailDraftInput = z.infer<typeof generateEmailDraftSchema>;
export type SaveEmailDraftInput = z.infer<typeof saveEmailDraftSchema>;

export type AgencyProfileFacts = {
  businessName: string | null;
  businessDescription: string | null;
  websiteUrl: string | null;
  servicesOffered: string | null;
  targetAudience: string | null;
  emailSignature: string | null;
};

export type LeadDraftFacts = {
  name: string;
  email: string;
  company: string | null;
  source: string | null;
  message: string | null;
};

export type QualificationDraftFacts = {
  summary: string | null;
  recommendedAction: string | null;
  missingInformation: string[];
} | null;

export function collectMissingInformationWarnings(input: {
  lead: LeadDraftFacts;
  profile: AgencyProfileFacts;
  qualification: QualificationDraftFacts;
}): string[] {
  const warnings: string[] = [];

  if (!input.lead.message) {
    warnings.push(
      "The original inquiry message is missing, so the reply stays general.",
    );
  }
  if (!input.qualification) {
    warnings.push(
      "No completed qualification is available, so the reply does not use an AI assessment.",
    );
  }
  if (!input.profile.businessName) {
    warnings.push(
      "Add a business name in agency settings before sending a branded reply.",
    );
  }
  if (!input.profile.businessDescription) {
    warnings.push("The agency business description is missing.");
  }
  if (!input.profile.servicesOffered) {
    warnings.push(
      "Services offered are not recorded, so the reply does not claim specific offerings.",
    );
  }
  if (!input.profile.targetAudience) {
    warnings.push("The target audience is not recorded in agency settings.");
  }
  if (!input.profile.emailSignature) {
    warnings.push("No preferred email signature is saved for this agency.");
  }

  return warnings.slice(0, 12);
}

function sourceContains(source: string, snippet: string): boolean {
  return source.toLowerCase().includes(snippet.toLowerCase());
}

export function findInventedBusinessClaims(
  output: Pick<EmailDraftOutput, "subject" | "email_body">,
  sourceText: string,
): string[] {
  const draftText = `${output.subject}\n${output.email_body}`;
  const claims: string[] = [];
  const patterns: Array<{ label: string; regex: RegExp }> = [
    { label: "a price or currency amount", regex: /\$\s*\d[\d,]*(?:\.\d+)?/g },
    {
      label: "a price or currency amount",
      regex: /\b\d[\d,]*(?:\.\d+)?\s*(?:usd|dollars)\b/gi,
    },
    { label: "a discount", regex: /\b\d+\s*%\s*off\b/gi },
    { label: "a discount", regex: /\bdiscount(?:s|ed)?\b/gi },
    { label: "a guarantee", regex: /\bguarantee(?:s|d)?\b/gi },
    { label: "a testimonial or case study", regex: /\btestimonials?\b/gi },
    { label: "a testimonial or case study", regex: /\bcase stud(?:y|ies)\b/gi },
    {
      label: "a project timeline",
      regex: /\b(?:within|in)\s+\d+\s+(?:day|week|month)s?\b/gi,
    },
    {
      label: "meeting availability",
      regex: /\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi,
    },
  ];

  for (const pattern of patterns) {
    const matches = draftText.match(pattern.regex) ?? [];
    for (const match of matches) {
      if (!sourceContains(sourceText, match.trim())) {
        claims.push(`${pattern.label}: ${match.trim()}`);
      }
    }
  }

  return [...new Set(claims)];
}

export function buildDraftSourceText(input: {
  lead: LeadDraftFacts;
  profile: AgencyProfileFacts;
  qualificationSummary: string | null;
  recommendedAction: string | null;
  workspaceName: string;
}): string {
  return [
    input.workspaceName,
    input.lead.name,
    input.lead.email,
    input.lead.company,
    input.lead.source,
    input.lead.message,
    input.profile.businessName,
    input.profile.businessDescription,
    input.profile.websiteUrl,
    input.profile.servicesOffered,
    input.profile.targetAudience,
    input.profile.emailSignature,
    input.qualificationSummary,
    input.recommendedAction,
  ]
    .filter((value): value is string => Boolean(value))
    .join("\n");
}
