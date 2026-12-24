import type { Database } from "@/lib/supabase/database.types";
import type { FollowupListQuery } from "@/services/followup.validation";

export type FollowupTask =
  Database["public"]["Tables"]["followup_tasks"]["Row"];
export type FollowupRecommendation =
  Database["public"]["Tables"]["followup_recommendations"]["Row"];
export type OrganizationNotification =
  Database["public"]["Tables"]["organization_notifications"]["Row"];

export type FollowupMemberOption = {
  user_id: string;
  role: "owner" | "admin" | "member";
  email: string | null;
  full_name: string | null;
};

export type FollowupTaskListItem = FollowupTask & {
  leadName: string;
  assignedLabel: string | null;
  overdue: boolean;
};

export type FollowupOverview = {
  tasks: FollowupTaskListItem[];
  members: FollowupMemberOption[];
  counts: {
    today: number;
    upcoming: number;
    overdue: number;
    completed: number;
    cancelled: number;
    paused: number;
  };
  totalCount: number;
  page: number;
  pageSize: number;
  timeZone: string;
  query: FollowupListQuery;
};

export type FollowupActionState = {
  error?: string;
  success?: string;
};
