import "server-only";

import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database, NotificationKind } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrganizationNotification } from "@/types/followup";

function databaseError(message: string): never {
  logger.error("notifications.database_failed");
  throw new AppError(message, "NOTIFICATION_DATABASE_ERROR", 500);
}

export async function createNotification(
  supabase: SupabaseClient<Database>,
  input: {
    organizationId: string;
    userId: string;
    taskId: string | null;
    kind: NotificationKind;
    title: string;
    body: string;
    occurrenceDate?: string | null;
  },
): Promise<void> {
  const { error } = await supabase.from("organization_notifications").insert({
    organization_id: input.organizationId,
    user_id: input.userId,
    task_id: input.taskId,
    kind: input.kind,
    title: input.title,
    body: input.body,
    occurrence_date: input.occurrenceDate ?? null,
  });

  if (error && error.code !== "23505") {
    logger.warn(
      error.code
        ? `notifications.insert_failed:${error.code}`
        : "notifications.insert_failed",
    );
  }
}

export async function listMyNotifications(): Promise<
  OrganizationNotification[]
> {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organization_notifications")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    databaseError("Could not load notifications.");
  }
  return data ?? [];
}

export async function markNotificationRead(
  notificationId: string,
): Promise<void> {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("organization_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId)
    .eq("id", notificationId);

  if (error) {
    databaseError("Could not update the notification.");
  }
}
