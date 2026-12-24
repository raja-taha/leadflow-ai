import { AppError } from "@/lib/errors";
import type { OrganizationRole } from "@/lib/supabase/database.types";

export function assertLeadAssigneeIsMember(
  assignedTo: string | null,
  memberUserIds: string[],
): void {
  if (assignedTo && !memberUserIds.includes(assignedTo)) {
    throw new AppError(
      "The assignee must belong to the active organization.",
      "INVALID_LEAD_ASSIGNEE",
      403,
    );
  }
}

export function assertCanDeleteLead(role: OrganizationRole): void {
  if (role !== "owner" && role !== "admin") {
    throw new AppError(
      "Only organization owners and admins can delete leads.",
      "LEAD_DELETE_FORBIDDEN",
      403,
    );
  }
}
