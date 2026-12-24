import type { EmailDraftTone } from "@/lib/supabase/database.types";

export type OrganizationProfile = {
  organizationId: string;
  businessName: string | null;
  businessDescription: string | null;
  websiteUrl: string | null;
  servicesOffered: string | null;
  targetAudience: string | null;
  emailSignature: string | null;
  defaultEmailTone: EmailDraftTone | null;
  updatedAt: string | null;
};

export type OrganizationProfileActionState = {
  error?: string;
  success?: string;
};
