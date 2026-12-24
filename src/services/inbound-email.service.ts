import "server-only";

import { z } from "zod";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { leadIdSchema } from "@/services/lead.validation";
import { createNotification } from "@/services/notification.service";
import type { InboundEmail } from "@/types/gmail";

const inboundIdSchema = z.string().uuid();

function databaseError(message: string, event: string): never {
  logger.error(event);
  throw new AppError(message, "INBOUND_EMAIL_DATABASE_ERROR", 500);
}

export async function listLeadInboundEmails(
  inputLeadId: string,
): Promise<InboundEmail[]> {
  const parsed = leadIdSchema.safeParse(inputLeadId);
  if (!parsed.success) {
    throw new AppError("The lead ID is invalid.", "INVALID_LEAD_ID", 400);
  }
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, email")
    .eq("organization_id", context.organizationId)
    .eq("id", parsed.data)
    .maybeSingle();
  if (leadError) {
    databaseError("Could not load the lead.", "inbound.lead_lookup_failed");
  }
  if (!lead) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }

  const { data, error } = await supabase
    .from("inbound_emails")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("lead_id", lead.id)
    .order("message_timestamp", { ascending: false });
  if (error) {
    databaseError(
      "Could not load inbound email history.",
      "inbound.lead_history_failed",
    );
  }
  return (data as InboundEmail[] | null) ?? [];
}

export async function listUnmatchedInboundEmails(): Promise<InboundEmail[]> {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inbound_emails")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("processing_status", "unmatched")
    .order("message_timestamp", { ascending: false })
    .limit(50);
  if (error) {
    databaseError(
      "Could not load unmatched inbound emails.",
      "inbound.unmatched_lookup_failed",
    );
  }
  return (data as InboundEmail[] | null) ?? [];
}

export async function associateInboundEmail(input: {
  inboundEmailId: unknown;
  leadId: unknown;
}): Promise<InboundEmail> {
  const inboundId = inboundIdSchema.safeParse(input.inboundEmailId);
  const leadId = leadIdSchema.safeParse(input.leadId);
  if (!inboundId.success || !leadId.success) {
    throw new AppError(
      "Choose a valid inbound email and lead.",
      "INBOUND_ASSOCIATION_INVALID",
      400,
    );
  }

  const context = await getOrganizationContext();
  const userClient = await createSupabaseServerClient();
  const { data: inbound, error } = await userClient
    .from("inbound_emails")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("id", inboundId.data)
    .maybeSingle();
  if (error) {
    databaseError(
      "Could not load the inbound email.",
      "inbound.association_lookup_failed",
    );
  }
  if (!inbound) {
    throw new AppError(
      "Inbound email not found.",
      "INBOUND_EMAIL_NOT_FOUND",
      404,
    );
  }
  if (inbound.processing_status !== "unmatched") {
    throw new AppError(
      "Only unmatched messages can be associated manually.",
      "INBOUND_EMAIL_NOT_UNMATCHED",
      409,
    );
  }

  const { data: lead, error: leadError } = await userClient
    .from("leads")
    .select("id, name, assigned_to, email")
    .eq("organization_id", context.organizationId)
    .eq("id", leadId.data)
    .maybeSingle();
  if (leadError) {
    databaseError(
      "Could not load the lead.",
      "inbound.association_lead_failed",
    );
  }
  if (!lead) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }

  const { data: updated, error: updateError } = await userClient
    .from("inbound_emails")
    .update({
      lead_id: lead.id,
      processing_status: "matched",
      match_method: "manual",
    })
    .eq("organization_id", context.organizationId)
    .eq("id", inbound.id)
    .eq("processing_status", "unmatched")
    .select("*")
    .maybeSingle();
  if (updateError || !updated) {
    databaseError(
      "The inbound email could not be associated.",
      "inbound.association_update_failed",
    );
  }

  const service = createSupabaseServiceClient();
  await service
    .from("leads")
    .update({
      last_inbound_at: inbound.message_timestamp,
      has_replied: true,
    })
    .eq("organization_id", context.organizationId)
    .eq("id", lead.id);

  const { data: pendingTasks } = await service
    .from("followup_tasks")
    .select("id")
    .eq("organization_id", context.organizationId)
    .eq("lead_id", lead.id)
    .eq("status", "pending");

  await service
    .from("followup_tasks")
    .update({
      status: "paused",
      paused_at: new Date().toISOString(),
      pause_reason: "Paused because the lead replied.",
    })
    .eq("organization_id", context.organizationId)
    .eq("lead_id", lead.id)
    .eq("status", "pending");

  const recipients = new Set<string>([context.userId]);
  if (lead.assigned_to) {
    recipients.add(lead.assigned_to);
  }
  for (const userId of recipients) {
    await createNotification(service, {
      organizationId: context.organizationId,
      userId,
      taskId: pendingTasks?.[0]?.id ?? null,
      kind: "lead_replied",
      title: "Lead replied",
      body: `${lead.name} replied. Review the conversation and paused follow-ups.`.slice(
        0,
        500,
      ),
    });
  }

  return updated as InboundEmail;
}
