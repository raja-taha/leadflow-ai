import { AppError } from "@/lib/errors";
import type { OrganizationRole } from "@/lib/supabase/database.types";

export function assertFollowupAssigneeIsMember(
  assignedTo: string | null,
  memberUserIds: string[],
): void {
  if (assignedTo && !memberUserIds.includes(assignedTo)) {
    throw new AppError(
      "The assignee must belong to the active organization.",
      "INVALID_FOLLOWUP_ASSIGNEE",
      403,
    );
  }
}

export function assertCanDeleteFollowup(role: OrganizationRole): void {
  if (role !== "owner" && role !== "admin") {
    throw new AppError(
      "Only organization owners and admins can delete follow-up tasks.",
      "FOLLOWUP_DELETE_FORBIDDEN",
      403,
    );
  }
}

export function assertCanReopenFollowup(status: string): void {
  if (status !== "completed" && status !== "cancelled" && status !== "paused") {
    throw new AppError(
      "Only completed, cancelled, or paused tasks can be reopened.",
      "FOLLOWUP_REOPEN_INVALID",
      409,
    );
  }
}
