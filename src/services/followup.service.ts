import "server-only";

import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  DEFAULT_TIMEZONE,
  endOfZonedDayUtc,
  resolveTimeZone,
  startOfZonedDayUtc,
  zonedDateStamp,
  zonedLocalDateTimeToUtcIso,
} from "@/lib/timezone";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  FollowupMemberOption,
  FollowupOverview,
  FollowupTask,
  FollowupTaskListItem,
} from "@/types/followup";
import { leadIdSchema } from "@/services/lead.validation";
import {
  dueAtFromLocal,
  followupIdSchema,
  followupMutationSchema,
  followupUpdateSchema,
  isOverdue,
  sanitizeFollowupSearchTerm,
  timezoneSchema,
  type FollowupListQuery,
} from "@/services/followup.validation";
import {
  assertCanDeleteFollowup,
  assertCanReopenFollowup,
  assertFollowupAssigneeIsMember,
} from "@/services/followup.authorization";
import { createNotification } from "@/services/notification.service";

const PAGE_SIZE = 20;

function databaseError(message: string, error?: unknown): never {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code.slice(0, 24)
      : null;
  logger.error(
    code ? `followup.database_failed:${code}` : "followup.database_failed",
  );
  throw new AppError(message, "FOLLOWUP_DATABASE_ERROR", 500);
}

function validateTaskId(input: unknown): string {
  const parsed = followupIdSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "The follow-up ID is invalid.",
      "INVALID_FOLLOWUP_ID",
      400,
    );
  }
  return parsed.data;
}

export async function getOrganizationTimeZone(
  supabase?: SupabaseClient<Database>,
  organizationId?: string,
): Promise<string> {
  const context = organizationId
    ? { organizationId }
    : await getOrganizationContext();
  const client = supabase ?? (await createSupabaseServerClient());
  const { data, error } = await client
    .from("organizations")
    .select("timezone")
    .eq("id", context.organizationId)
    .maybeSingle();

  if (error || !data) {
    return DEFAULT_TIMEZONE;
  }
  return resolveTimeZone(data.timezone);
}

async function loadMembers(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<FollowupMemberOption[]> {
  const { data, error } = await supabase.rpc(
    "list_organization_member_options",
    { p_organization_id: organizationId },
  );
  if (error) {
    databaseError("Could not load organization members.", error);
  }
  return data ?? [];
}

async function validateAssignee(
  assignedTo: string | null,
  organizationId: string,
  supabase: SupabaseClient<Database>,
): Promise<void> {
  if (!assignedTo) {
    return;
  }
  const { data, error } = await supabase
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", organizationId)
    .eq("user_id", assignedTo)
    .maybeSingle();
  if (error) {
    databaseError("Could not verify the follow-up assignee.", error);
  }
  assertFollowupAssigneeIsMember(assignedTo, data ? [data.user_id] : []);
}

async function requireLead(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  leadId: string,
) {
  const { data, error } = await supabase
    .from("leads")
    .select("id, name, status")
    .eq("organization_id", organizationId)
    .eq("id", leadId)
    .maybeSingle();
  if (error) {
    databaseError("Could not load the lead.", error);
  }
  if (!data) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }
  return data;
}

async function requireTask(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  taskId: string,
): Promise<FollowupTask> {
  const { data, error } = await supabase
    .from("followup_tasks")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", taskId)
    .maybeSingle();
  if (error) {
    databaseError("Could not load the follow-up task.", error);
  }
  if (!data) {
    throw new AppError("Follow-up task not found.", "FOLLOWUP_NOT_FOUND", 404);
  }
  return data;
}

function memberLabel(
  members: FollowupMemberOption[],
  userId: string | null,
): string | null {
  if (!userId) {
    return null;
  }
  const member = members.find((item) => item.user_id === userId);
  return member?.full_name ?? member?.email ?? "Organization member";
}

async function decorateTasks(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  tasks: FollowupTask[],
  members: FollowupMemberOption[],
): Promise<FollowupTaskListItem[]> {
  const leadIds = [...new Set(tasks.map((task) => task.lead_id))];
  const leadNames = new Map<string, string>();
  if (leadIds.length > 0) {
    const { data, error } = await supabase
      .from("leads")
      .select("id, name")
      .eq("organization_id", organizationId)
      .in("id", leadIds);
    if (error) {
      databaseError("Could not load follow-up leads.", error);
    }
    for (const lead of data ?? []) {
      leadNames.set(lead.id, lead.name);
    }
  }

  return tasks.map((task) => ({
    ...task,
    leadName: leadNames.get(task.lead_id) ?? "Lead",
    assignedLabel: memberLabel(members, task.assigned_to),
    overdue: isOverdue(task.status, task.due_at),
  }));
}

async function countTasks(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  apply: (
    query: ReturnType<ReturnType<SupabaseClient<Database>["from"]>["select"]>,
  ) => PromiseLike<{ count: number | null; error: { message: string } | null }>,
): Promise<number> {
  const query = apply(
    supabase
      .from("followup_tasks")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId),
  );
  const { count, error } = await query;
  if (error) {
    databaseError("Could not count follow-up tasks.", error);
  }
  return count ?? 0;
}

export async function getFollowupOverview(
  query: FollowupListQuery,
): Promise<FollowupOverview> {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const timeZone = await getOrganizationTimeZone(
    supabase,
    context.organizationId,
  );
  const now = new Date();
  const startToday = startOfZonedDayUtc(now, timeZone).toISOString();
  const endToday = endOfZonedDayUtc(now, timeZone).toISOString();
  const members = await loadMembers(supabase, context.organizationId);

  let taskQuery = supabase
    .from("followup_tasks")
    .select("*", { count: "exact" })
    .eq("organization_id", context.organizationId);

  const searchTerm = sanitizeFollowupSearchTerm(query.q);
  if (searchTerm) {
    taskQuery = taskQuery.ilike("title", `%${searchTerm}%`);
  }
  if (query.status) {
    taskQuery = taskQuery.eq("status", query.status);
  }
  if (query.priority) {
    taskQuery = taskQuery.eq("priority", query.priority);
  }
  if (query.assignee === "unassigned") {
    taskQuery = taskQuery.is("assigned_to", null);
  } else if (query.assignee) {
    taskQuery = taskQuery.eq("assigned_to", query.assignee);
  }
  if (query.dueFrom) {
    taskQuery = taskQuery.gte(
      "due_at",
      zonedLocalDateTimeToUtcIso(`${query.dueFrom}T00:00`, timeZone),
    );
  }
  if (query.dueTo) {
    taskQuery = taskQuery.lte(
      "due_at",
      zonedLocalDateTimeToUtcIso(`${query.dueTo}T23:59`, timeZone),
    );
  }

  if (query.bucket === "today") {
    taskQuery = taskQuery
      .eq("status", "pending")
      .gte("due_at", startToday)
      .lte("due_at", endToday);
  } else if (query.bucket === "upcoming") {
    taskQuery = taskQuery.eq("status", "pending").gt("due_at", endToday);
  } else if (query.bucket === "overdue") {
    taskQuery = taskQuery
      .eq("status", "pending")
      .lt("due_at", now.toISOString());
  } else if (query.bucket === "completed") {
    taskQuery = taskQuery.eq("status", "completed");
  } else if (query.bucket === "cancelled") {
    taskQuery = taskQuery.eq("status", "cancelled");
  } else if (query.bucket === "paused") {
    taskQuery = taskQuery.eq("status", "paused");
  }

  const from = (query.page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;
  const listResult = await taskQuery
    .order(query.sortBy, { ascending: query.direction === "asc" })
    .range(from, to);

  if (listResult.error) {
    databaseError("Could not load follow-up tasks.", listResult.error);
  }

  const [today, upcoming, overdue, completed, cancelled, paused] =
    await Promise.all([
      countTasks(supabase, context.organizationId, (builder) =>
        builder
          .eq("status", "pending")
          .gte("due_at", startToday)
          .lte("due_at", endToday),
      ),
      countTasks(supabase, context.organizationId, (builder) =>
        builder.eq("status", "pending").gt("due_at", endToday),
      ),
      countTasks(supabase, context.organizationId, (builder) =>
        builder.eq("status", "pending").lt("due_at", now.toISOString()),
      ),
      countTasks(supabase, context.organizationId, (builder) =>
        builder.eq("status", "completed"),
      ),
      countTasks(supabase, context.organizationId, (builder) =>
        builder.eq("status", "cancelled"),
      ),
      countTasks(supabase, context.organizationId, (builder) =>
        builder.eq("status", "paused"),
      ),
    ]);

  return {
    tasks: await decorateTasks(
      supabase,
      context.organizationId,
      listResult.data ?? [],
      members,
    ),
    members,
    counts: { today, upcoming, overdue, completed, cancelled, paused },
    totalCount: listResult.count ?? 0,
    page: query.page,
    pageSize: PAGE_SIZE,
    timeZone,
    query,
  };
}

export async function getLeadFollowups(inputLeadId: string): Promise<{
  upcoming: FollowupTaskListItem[];
  overdue: FollowupTaskListItem[];
  completed: FollowupTaskListItem[];
  paused: FollowupTaskListItem[];
  members: FollowupMemberOption[];
  timeZone: string;
}> {
  const parsedLeadId = leadIdSchema.safeParse(inputLeadId);
  if (!parsedLeadId.success) {
    throw new AppError("The lead ID is invalid.", "INVALID_LEAD_ID", 400);
  }
  const leadId = parsedLeadId.data;
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  await requireLead(supabase, context.organizationId, leadId);
  const timeZone = await getOrganizationTimeZone(
    supabase,
    context.organizationId,
  );
  const members = await loadMembers(supabase, context.organizationId);
  const { data, error } = await supabase
    .from("followup_tasks")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("lead_id", leadId)
    .order("due_at", { ascending: true });

  if (error) {
    databaseError("Could not load lead follow-ups.", error);
  }

  const items = await decorateTasks(
    supabase,
    context.organizationId,
    data ?? [],
    members,
  );
  const now = Date.now();
  return {
    upcoming: items.filter(
      (task) =>
        task.status === "pending" && new Date(task.due_at).getTime() >= now,
    ),
    overdue: items.filter((task) => task.overdue),
    completed: items.filter((task) => task.status === "completed"),
    paused: items.filter((task) => task.status === "paused"),
    members,
    timeZone,
  };
}

export async function getFollowupFormData(taskId?: string): Promise<{
  task: FollowupTaskListItem | null;
  members: FollowupMemberOption[];
  leads: Array<{ id: string; name: string }>;
  timeZone: string;
}> {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const timeZone = await getOrganizationTimeZone(
    supabase,
    context.organizationId,
  );
  const members = await loadMembers(supabase, context.organizationId);
  const { data: leads, error: leadsError } = await supabase
    .from("leads")
    .select("id, name")
    .eq("organization_id", context.organizationId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (leadsError) {
    databaseError("Could not load leads.", leadsError);
  }

  if (!taskId) {
    return { task: null, members, leads: leads ?? [], timeZone };
  }

  const task = await requireTask(
    supabase,
    context.organizationId,
    validateTaskId(taskId),
  );
  const [decorated] = await decorateTasks(
    supabase,
    context.organizationId,
    [task],
    members,
  );
  return { task: decorated, members, leads: leads ?? [], timeZone };
}

export async function createFollowupTask(
  input: unknown,
  extras?: {
    source?: "manual" | "ai_recommendation";
    recommendationId?: string;
  },
): Promise<FollowupTask> {
  const parsed = followupMutationSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "Review the follow-up details and try again.",
      "INVALID_FOLLOWUP",
      400,
    );
  }

  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  await requireLead(supabase, context.organizationId, parsed.data.leadId);
  await validateAssignee(
    parsed.data.assignedTo,
    context.organizationId,
    supabase,
  );
  const timeZone = await getOrganizationTimeZone(
    supabase,
    context.organizationId,
  );

  if (extras?.recommendationId) {
    const { data: existing } = await supabase
      .from("followup_tasks")
      .select("*")
      .eq("organization_id", context.organizationId)
      .eq("recommendation_id", extras.recommendationId)
      .eq("status", "pending")
      .maybeSingle();
    if (existing) {
      return existing;
    }
  }

  const { data, error } = await supabase
    .from("followup_tasks")
    .insert({
      organization_id: context.organizationId,
      lead_id: parsed.data.leadId,
      assigned_to: parsed.data.assignedTo,
      title: parsed.data.title,
      description: parsed.data.description,
      due_at: dueAtFromLocal(parsed.data.dueAtLocal, timeZone),
      status: "pending",
      priority: parsed.data.priority,
      source: extras?.source ?? "manual",
      recommendation_id: extras?.recommendationId ?? null,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505" && extras?.recommendationId) {
      const { data: duplicate } = await supabase
        .from("followup_tasks")
        .select("*")
        .eq("organization_id", context.organizationId)
        .eq("recommendation_id", extras.recommendationId)
        .eq("status", "pending")
        .maybeSingle();
      if (duplicate) {
        return duplicate;
      }
    }
    databaseError("Could not create the follow-up task.", error);
  }

  if (data.assigned_to) {
    await createNotification(supabase, {
      organizationId: context.organizationId,
      userId: data.assigned_to,
      taskId: data.id,
      kind: "followup_assigned",
      title: "Follow-up assigned",
      body: data.title,
      occurrenceDate: zonedDateStamp(new Date(), timeZone),
    });
  }

  return data;
}

export async function updateFollowupTask(
  input: unknown,
): Promise<FollowupTask> {
  const parsed = followupUpdateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "Review the follow-up details and try again.",
      "INVALID_FOLLOWUP",
      400,
    );
  }

  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const existing = await requireTask(
    supabase,
    context.organizationId,
    parsed.data.taskId,
  );
  await requireLead(supabase, context.organizationId, parsed.data.leadId);
  await validateAssignee(
    parsed.data.assignedTo,
    context.organizationId,
    supabase,
  );
  const timeZone = await getOrganizationTimeZone(
    supabase,
    context.organizationId,
  );

  const { data, error } = await supabase
    .from("followup_tasks")
    .update({
      lead_id: parsed.data.leadId,
      assigned_to: parsed.data.assignedTo,
      title: parsed.data.title,
      description: parsed.data.description,
      due_at: dueAtFromLocal(parsed.data.dueAtLocal, timeZone),
      priority: parsed.data.priority,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", existing.id)
    .select("*")
    .maybeSingle();

  if (error) {
    databaseError("Could not update the follow-up task.", error);
  }
  if (!data) {
    throw new AppError("Follow-up task not found.", "FOLLOWUP_NOT_FOUND", 404);
  }

  if (data.assigned_to && data.assigned_to !== existing.assigned_to) {
    await createNotification(supabase, {
      organizationId: context.organizationId,
      userId: data.assigned_to,
      taskId: data.id,
      kind: "followup_assigned",
      title: "Follow-up assigned",
      body: data.title,
      occurrenceDate: zonedDateStamp(new Date(), timeZone),
    });
  }

  return data;
}

async function setTaskStatus(
  taskId: unknown,
  status: FollowupTask["status"],
): Promise<FollowupTask> {
  const id = validateTaskId(taskId);
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const existing = await requireTask(supabase, context.organizationId, id);
  if (status === "pending") {
    assertCanReopenFollowup(existing.status);
  }

  const { data, error } = await supabase
    .from("followup_tasks")
    .update(
      status === "pending"
        ? { status, paused_at: null, pause_reason: null }
        : { status },
    )
    .eq("organization_id", context.organizationId)
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    databaseError("Could not update the follow-up status.", error);
  }
  if (!data) {
    throw new AppError("Follow-up task not found.", "FOLLOWUP_NOT_FOUND", 404);
  }

  if (status === "completed" && data.assigned_to) {
    const timeZone = await getOrganizationTimeZone(
      supabase,
      context.organizationId,
    );
    await createNotification(supabase, {
      organizationId: context.organizationId,
      userId: data.assigned_to,
      taskId: data.id,
      kind: "followup_completed",
      title: "Follow-up completed",
      body: data.title,
      occurrenceDate: zonedDateStamp(new Date(), timeZone),
    });
  }

  return data;
}

export async function completeFollowupTask(taskId: unknown) {
  return setTaskStatus(taskId, "completed");
}

export async function cancelFollowupTask(taskId: unknown) {
  return setTaskStatus(taskId, "cancelled");
}

export async function reopenFollowupTask(taskId: unknown) {
  return setTaskStatus(taskId, "pending");
}

export async function deleteFollowupTask(taskId: unknown): Promise<void> {
  const id = validateTaskId(taskId);
  const context = await getOrganizationContext();
  assertCanDeleteFollowup(context.role);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("followup_tasks")
    .delete()
    .eq("organization_id", context.organizationId)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    databaseError("Could not delete the follow-up task.", error);
  }
  if (!data) {
    throw new AppError("Follow-up task not found.", "FOLLOWUP_NOT_FOUND", 404);
  }
}

export async function updateOrganizationTimeZone(
  input: unknown,
): Promise<string> {
  const parsed = timezoneSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("Enter a valid IANA timezone.", "INVALID_TIMEZONE", 400);
  }
  const context = await getOrganizationContext();
  if (context.role !== "owner" && context.role !== "admin") {
    throw new AppError(
      "Only organization owners and admins can update the timezone.",
      "TIMEZONE_FORBIDDEN",
      403,
    );
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organizations")
    .update({ timezone: parsed.data })
    .eq("id", context.organizationId)
    .select("timezone")
    .maybeSingle();
  if (error) {
    databaseError("Could not save the timezone.", error);
  }
  if (!data) {
    throw new AppError(
      "The timezone could not be saved.",
      "TIMEZONE_NOT_SAVED",
      403,
    );
  }
  return data.timezone;
}
