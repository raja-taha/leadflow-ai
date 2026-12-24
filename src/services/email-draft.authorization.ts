import { AppError } from "@/lib/errors";
import type { OrganizationRole } from "@/lib/supabase/database.types";

const organizationRoles: OrganizationRole[] = ["owner", "admin", "member"];

export function assertCanManageEmailDrafts(role: OrganizationRole): void {
  if (!organizationRoles.includes(role)) {
    throw new AppError(
      "Only organization members can manage email drafts.",
      "EMAIL_DRAFT_FORBIDDEN",
      403,
    );
  }
}

export function assertCanManageAgencyProfile(role: OrganizationRole): void {
  if (role !== "owner" && role !== "admin") {
    throw new AppError(
      "Only organization owners and admins can update the agency profile.",
      "AGENCY_PROFILE_FORBIDDEN",
      403,
    );
  }
}
