import "server-only";

import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type {
  DashboardSummary,
  Lead,
  LeadListQuery,
  LeadOverview,
} from "@/types/lead";
import {
  leadIdSchema,
  leadMutationSchema,
  leadUpdateSchema,
  sanitizeLeadSearchTerm,
} from "@/services/lead.validation";
import {
  assertCanDeleteLead,
  assertLeadAssigneeIsMember,
} from "@/services/lead.authorization";

function databaseError(message: string, error: unknown): never {
  logger.error("leads.database_operation_failed", error);
  throw new AppError(message, "LEAD_DATABASE_ERROR", 500);
}

function validateLeadId(input: unknown): string {
  const parsed = leadIdSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("The lead ID is invalid.", "INVALID_LEAD_ID", 400);
  }
  return parsed.data;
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
    databaseError("Could not verify the lead assignee.", error);
  }

  assertLeadAssigneeIsMember(assignedTo, data ? [data.user_id] : []);
}

async function loadMembers(
  supabase: SupabaseClient<Database>,
  organizationId: string,
) {
  const { data, error } = await supabase.rpc(
    "list_organization_member_options",
    { p_organization_id: organizationId },
  );

  if (error) {
    databaseError("Could not load organization members.", error);
  }

  return data;
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const [statsResult, leadsResult] = await Promise.all([
    supabase.rpc("get_lead_stats", {
      p_organization_id: context.organizationId,
    }),
    supabase
      .from("leads")
      .select("*")
      .eq("organization_id", context.organizationId)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  if (statsResult.error) {
    databaseError("Could not load lead statistics.", statsResult.error);
  }
  if (leadsResult.error) {
    databaseError(
      "Could not load recent leads for this organization.",
      leadsResult.error,
    );
  }

  const stats = statsResult.data[0];
  if (!stats) {
    databaseError(
      "Lead statistics were unavailable.",
      new Error("Missing stats"),
    );
  }

  return {
    stats,
    recentLeads: leadsResult.data ?? [],
  };
}

export async function getLeadOverview(
  queryOptions: LeadListQuery,
): Promise<LeadOverview> {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const pageSize = 20;
  const from = (queryOptions.page - 1) * pageSize;
  const to = from + pageSize - 1;

  let leadQuery = supabase
    .from("leads")
    .select("*", { count: "exact" })
    .eq("organization_id", context.organizationId);

  const searchTerm = sanitizeLeadSearchTerm(queryOptions.q);
  if (searchTerm) {
    leadQuery = leadQuery.or(
      `name.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%,company.ilike.%${searchTerm}%,source.ilike.%${searchTerm}%`,
    );
  }
  if (queryOptions.status) {
    leadQuery = leadQuery.eq("status", queryOptions.status);
  }
  if (queryOptions.temperature) {
    leadQuery = leadQuery.eq("temperature", queryOptions.temperature);
  }
  if (queryOptions.assignee === "unassigned") {
    leadQuery = leadQuery.is("assigned_to", null);
  } else if (queryOptions.assignee) {
    leadQuery = leadQuery.eq("assigned_to", queryOptions.assignee);
  }

  const [leadsResult, statsResult, members] = await Promise.all([
    leadQuery
      .order(queryOptions.sortBy, {
        ascending: queryOptions.direction === "asc",
        nullsFirst: false,
      })
      .range(from, to),
    supabase.rpc("get_lead_stats", {
      p_organization_id: context.organizationId,
    }),
    loadMembers(supabase, context.organizationId),
  ]);

  if (leadsResult.error) {
    databaseError(
      "Could not load leads for this organization.",
      leadsResult.error,
    );
  }
  if (statsResult.error) {
    databaseError("Could not load lead statistics.", statsResult.error);
  }

  const stats = statsResult.data[0];
  if (!stats) {
    databaseError(
      "Lead statistics were unavailable.",
      new Error("Missing stats"),
    );
  }

  return {
    leads: leadsResult.data ?? [],
    members,
    stats,
    totalCount: leadsResult.count ?? 0,
    page: queryOptions.page,
    pageSize,
  };
}

export async function getLeadFormData(leadId?: string): Promise<{
  lead: Lead | null;
  members: Awaited<ReturnType<typeof loadMembers>>;
}> {
  const context = await getOrganizationContext();
  const id = leadId === undefined ? undefined : validateLeadId(leadId);
  const supabase = await createSupabaseServerClient();

  const membersPromise = loadMembers(supabase, context.organizationId);
  if (id === undefined) {
    return { lead: null, members: await membersPromise };
  }

  const [leadResult, members] = await Promise.all([
    supabase
      .from("leads")
      .select("*")
      .eq("organization_id", context.organizationId)
      .eq("id", id)
      .maybeSingle(),
    membersPromise,
  ]);

  if (leadResult.error) {
    databaseError("Could not load the lead.", leadResult.error);
  }
  if (!leadResult.data) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }

  return { lead: leadResult.data, members };
}

export async function getLeadDetail(leadId: string): Promise<{
  lead: Lead;
  assignedMember: Awaited<ReturnType<typeof loadMembers>>[number] | null;
  role: "owner" | "admin" | "member";
}> {
  const context = await getOrganizationContext();
  const id = validateLeadId(leadId);
  const supabase = await createSupabaseServerClient();
  const [leadResult, members] = await Promise.all([
    supabase
      .from("leads")
      .select("*")
      .eq("organization_id", context.organizationId)
      .eq("id", id)
      .maybeSingle(),
    loadMembers(supabase, context.organizationId),
  ]);

  if (leadResult.error) {
    databaseError("Could not load the lead.", leadResult.error);
  }
  if (!leadResult.data) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }

  const lead = leadResult.data;
  return {
    lead,
    assignedMember:
      members.find((member) => member.user_id === lead.assigned_to) ?? null,
    role: context.role,
  };
}

export async function createLead(input: unknown): Promise<{ id: string }> {
  const parsed = leadMutationSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("Lead details are invalid.", "INVALID_LEAD", 400);
  }

  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  await validateAssignee(
    parsed.data.assigned_to,
    context.organizationId,
    supabase,
  );
  const { data, error } = await supabase
    .from("leads")
    .insert({
      ...parsed.data,
      organization_id: context.organizationId,
    })
    .select("id")
    .single();

  if (error) {
    databaseError("Could not create the lead.", error);
  }

  return { id: data.id };
}

export async function updateLead(input: unknown): Promise<{ id: string }> {
  const parsed = leadUpdateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("Lead details are invalid.", "INVALID_LEAD", 400);
  }

  const { leadId, ...updates } = parsed.data;
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  await validateAssignee(updates.assigned_to, context.organizationId, supabase);
  const { data, error } = await supabase
    .from("leads")
    .update(updates)
    .eq("organization_id", context.organizationId)
    .eq("id", leadId)
    .select("id")
    .maybeSingle();

  if (error) {
    databaseError("Could not update the lead.", error);
  }
  if (!data) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }

  return { id: data.id };
}

export async function deleteLead(input: unknown): Promise<void> {
  const id = validateLeadId(input);
  const context = await getOrganizationContext();
  assertCanDeleteLead(context.role);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("leads")
    .delete()
    .eq("organization_id", context.organizationId)
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    databaseError("Could not delete the lead.", error);
  }
  if (!data) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }
}
