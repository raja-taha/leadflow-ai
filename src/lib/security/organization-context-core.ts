import { z } from "zod";
import { AppError } from "@/lib/errors";
import type { OrganizationRole } from "@/lib/supabase/database.types";

export type OrganizationMembership = {
  organization_id: string;
  role: OrganizationRole;
};

export type OrganizationContext = {
  userId: string;
  userEmail: string | null;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: OrganizationRole;
};

type ResolvedOrganizationMembership = {
  organizationId: string;
  role: OrganizationRole;
};

export class AuthenticationRequiredError extends AppError {
  constructor() {
    super("Authentication is required.", "AUTHENTICATION_REQUIRED", 401);
    this.name = "AuthenticationRequiredError";
  }
}

export class OrganizationMembershipMissingError extends AppError {
  constructor() {
    super("No organization membership was found.", "NO_MEMBERSHIP", 403);
    this.name = "OrganizationMembershipMissingError";
  }
}

export class OrganizationAccessDeniedError extends AppError {
  constructor() {
    super(
      "The selected organization is not available.",
      "ORG_ACCESS_DENIED",
      403,
    );
    this.name = "OrganizationAccessDeniedError";
  }
}

export class EmailVerificationRequiredError extends AppError {
  constructor() {
    super(
      "Verify your email address before continuing.",
      "EMAIL_VERIFICATION_REQUIRED",
      403,
    );
    this.name = "EmailVerificationRequiredError";
  }
}

export function resolveOrganizationMembership(
  userId: string | null,
  memberships: OrganizationMembership[],
  activeOrganizationId?: string,
): ResolvedOrganizationMembership {
  if (!userId) {
    throw new AuthenticationRequiredError();
  }

  let selectedOrganizationId: string | undefined;
  if (activeOrganizationId !== undefined) {
    const parsedId = z.string().uuid().safeParse(activeOrganizationId);
    if (!parsedId.success) {
      throw new OrganizationAccessDeniedError();
    }
    selectedOrganizationId = parsedId.data;
  }

  if (memberships.length === 0) {
    throw new OrganizationMembershipMissingError();
  }

  const membership = selectedOrganizationId
    ? memberships.find(
        (candidate) => candidate.organization_id === selectedOrganizationId,
      )
    : memberships[0];

  if (!membership) {
    throw new OrganizationAccessDeniedError();
  }

  return {
    organizationId: membership.organization_id,
    role: membership.role,
  };
}
