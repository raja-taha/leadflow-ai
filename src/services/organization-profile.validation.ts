import { z } from "zod";
import { emailDraftTones } from "@/services/email-draft.validation";

const optionalText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .optional()
    .transform((value) => value || null);

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((value) => value || null)
  .refine(
    (value) => value === null || /^https?:\/\/[^\s]+$/i.test(value),
    "Enter a website URL that starts with http:// or https://.",
  );

export const organizationProfileSchema = z.object({
  businessName: optionalText(120).refine(
    (value) => value === null || value.length >= 2,
    "Business name must be at least 2 characters.",
  ),
  businessDescription: optionalText(2000),
  websiteUrl: optionalUrl,
  servicesOffered: optionalText(2000),
  targetAudience: optionalText(1000),
  emailSignature: optionalText(1000),
  defaultEmailTone: z
    .union([z.enum(emailDraftTones), z.literal(""), z.null(), z.undefined()])
    .transform((value) => (typeof value === "string" && value ? value : null)),
});

export type OrganizationProfileInput = z.infer<
  typeof organizationProfileSchema
>;
