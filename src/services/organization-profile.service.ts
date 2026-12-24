import "server-only";

import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { OrganizationProfile } from "@/types/organization-profile";
import { assertCanManageAgencyProfile } from "@/services/email-draft.authorization";
import { organizationProfileSchema } from "@/services/organization-profile.validation";

function databaseError(message: string, error?: unknown): never {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code.slice(0, 24)
      : null;
  logger.error(
    code
      ? `agency_profile.database_failed:${code}`
      : "agency_profile.database_failed",
  );
  throw new AppError(message, "AGENCY_PROFILE_DATABASE_ERROR", 500);
}

function emptyProfile(organizationId: string): OrganizationProfile {
  return {
    organizationId,
    businessName: null,
    businessDescription: null,
    websiteUrl: null,
    servicesOffered: null,
    targetAudience: null,
    emailSignature: null,
    defaultEmailTone: null,
    updatedAt: null,
  };
}

export async function getOrganizationProfile(): Promise<OrganizationProfile> {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organization_profiles")
    .select(
      "organization_id, business_name, business_description, website_url, services_offered, target_audience, email_signature, default_email_tone, updated_at",
    )
    .eq("organization_id", context.organizationId)
    .maybeSingle();

  if (error) {
    databaseError("Could not load the agency profile.", error);
  }

  if (!data) {
    return emptyProfile(context.organizationId);
  }

  return {
    organizationId: data.organization_id,
    businessName: data.business_name,
    businessDescription: data.business_description,
    websiteUrl: data.website_url,
    servicesOffered: data.services_offered,
    targetAudience: data.target_audience,
    emailSignature: data.email_signature,
    defaultEmailTone: data.default_email_tone,
    updatedAt: data.updated_at,
  };
}

export async function updateOrganizationProfile(
  input: unknown,
): Promise<OrganizationProfile> {
  const parsed = organizationProfileSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "Review the agency profile fields and try again.",
      "INVALID_AGENCY_PROFILE",
      400,
    );
  }

  const context = await getOrganizationContext();
  assertCanManageAgencyProfile(context.role);
  const supabase = await createSupabaseServerClient();
  const payload = {
    organization_id: context.organizationId,
    business_name: parsed.data.businessName,
    business_description: parsed.data.businessDescription,
    website_url: parsed.data.websiteUrl,
    services_offered: parsed.data.servicesOffered,
    target_audience: parsed.data.targetAudience,
    email_signature: parsed.data.emailSignature,
    default_email_tone: parsed.data.defaultEmailTone,
  };

  const { data: existing, error: existingError } = await supabase
    .from("organization_profiles")
    .select("organization_id")
    .eq("organization_id", context.organizationId)
    .maybeSingle();

  if (existingError) {
    databaseError("Could not save the agency profile.", existingError);
  }

  const write = existing
    ? supabase
        .from("organization_profiles")
        .update({
          business_name: payload.business_name,
          business_description: payload.business_description,
          website_url: payload.website_url,
          services_offered: payload.services_offered,
          target_audience: payload.target_audience,
          email_signature: payload.email_signature,
          default_email_tone: payload.default_email_tone,
        })
        .eq("organization_id", context.organizationId)
        .select(
          "organization_id, business_name, business_description, website_url, services_offered, target_audience, email_signature, default_email_tone, updated_at",
        )
        .maybeSingle()
    : supabase
        .from("organization_profiles")
        .insert(payload)
        .select(
          "organization_id, business_name, business_description, website_url, services_offered, target_audience, email_signature, default_email_tone, updated_at",
        )
        .maybeSingle();

  const { data, error } = await write;
  if (error) {
    databaseError("Could not save the agency profile.", error);
  }
  if (!data) {
    throw new AppError(
      "The agency profile could not be saved.",
      "AGENCY_PROFILE_NOT_SAVED",
      403,
    );
  }

  return {
    organizationId: data.organization_id,
    businessName: data.business_name,
    businessDescription: data.business_description,
    websiteUrl: data.website_url,
    servicesOffered: data.services_offered,
    targetAudience: data.target_audience,
    emailSignature: data.email_signature,
    defaultEmailTone: data.default_email_tone,
    updatedAt: data.updated_at,
  };
}
