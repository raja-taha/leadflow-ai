import "server-only";

import { cookies } from "next/headers";
import { AppError } from "@/lib/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  AuthenticationRequiredError,
  EmailVerificationRequiredError,
  OrganizationAccessDeniedError,
  resolveOrganizationMembership,
} from "@/lib/security/organization-context-core";
import type { OrganizationContext } from "@/lib/security/organization-context-core";

export {
  AuthenticationRequiredError,
  EmailVerificationRequiredError,
  OrganizationAccessDeniedError,
  OrganizationMembershipMissingError,
  resolveOrganizationMembership,
} from "@/lib/security/organization-context-core";
export type {
  OrganizationContext,
  OrganizationMembership,
} from "@/lib/security/organization-context-core";

export async function getOrganizationContext(): Promise<OrganizationContext> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new AuthenticationRequiredError();
  }

  if (!user.email_confirmed_at) {
    throw new EmailVerificationRequiredError();
  }

  const { data: memberships, error: membershipsError } = await supabase
    .from("organization_members")
    .select("organization_id, role")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (membershipsError) {
    throw new AppError(
      "Could not verify organization membership.",
      "MEMBERSHIP_LOOKUP_FAILED",
      500,
    );
  }

  const cookieStore = await cookies();
  const selection = resolveOrganizationMembership(
    user.id,
    memberships,
    cookieStore.get("active_organization_id")?.value,
  );
  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name, slug")
    .eq("id", selection.organizationId)
    .maybeSingle();

  if (organizationError) {
    throw new AppError(
      "Could not load the active organization.",
      "ORGANIZATION_LOOKUP_FAILED",
      500,
    );
  }

  if (!organization) {
    throw new OrganizationAccessDeniedError();
  }

  return {
    userId: user.id,
    userEmail: user.email ?? null,
    organizationId: organization.id,
    organizationName: organization.name,
    organizationSlug: organization.slug,
    role: selection.role,
  };
}
