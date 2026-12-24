import "server-only";

import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  buildGmailMimeMessage,
  encodeGmailRawMessage,
  assertSafeEmailAddress,
} from "@/lib/gmail/mime";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { leadIdSchema } from "@/services/lead.validation";
import { emailDraftIdSchema } from "@/services/email-draft.validation";
import { assertCanManageEmailDrafts } from "@/services/email-draft.authorization";
import {
  fetchGmailRfcMessageId,
  getAuthorizedMemberGmailTokens,
  sendGmailRawMessage,
} from "@/services/gmail.service";
import type { EmailSendAttempt } from "@/types/gmail";
import { z } from "zod";

const STALE_SENDING_MS = 2 * 60 * 1000;
const reconcileDecisionSchema = z.enum([
  "confirmed_sent",
  "confirmed_not_sent",
]);

function databaseError(message: string, event: string, error?: unknown): never {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code.slice(0, 24)
      : null;
  logger.error(code ? `${event}:${code}` : event);
  throw new AppError(message, "EMAIL_SEND_DATABASE_ERROR", 500);
}

function serviceClient(): SupabaseClient<Database> {
  try {
    return createSupabaseServiceClient();
  } catch {
    logger.error("email_send.service_role_unavailable");
    throw new AppError(
      "Email sending is not configured.",
      "EMAIL_SEND_UNAVAILABLE",
      500,
    );
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

async function loadDraft(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  draftId: string,
) {
  const { data, error } = await supabase
    .from("email_drafts")
    .select("id, organization_id, lead_id, subject, body, status")
    .eq("organization_id", organizationId)
    .eq("id", draftId)
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not load the email draft.",
      "email_send.draft_lookup",
      error,
    );
  }
  if (!data) {
    throw new AppError("Email draft not found.", "EMAIL_DRAFT_NOT_FOUND", 404);
  }
  return data;
}

async function loadLead(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  leadId: string,
) {
  const { data, error } = await supabase
    .from("leads")
    .select("id, email")
    .eq("organization_id", organizationId)
    .eq("id", leadId)
    .maybeSingle();

  if (error) {
    databaseError("Could not load the lead.", "email_send.lead_lookup", error);
  }
  if (!data) {
    throw new AppError("Lead not found.", "LEAD_NOT_FOUND", 404);
  }
  return data;
}

async function loadLatestAttempt(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  draftId: string,
): Promise<EmailSendAttempt | null> {
  const { data, error } = await supabase
    .from("email_send_attempts")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("email_draft_id", draftId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not load email sending history.",
      "email_send.attempt_lookup",
      error,
    );
  }
  return (data as EmailSendAttempt | null) ?? null;
}

async function markAttempt(
  attemptId: string,
  organizationId: string,
  values: Database["public"]["Tables"]["email_send_attempts"]["Update"],
): Promise<void> {
  const supabase = serviceClient();
  const { error } = await supabase
    .from("email_send_attempts")
    .update(values)
    .eq("id", attemptId)
    .eq("organization_id", organizationId);
  if (error) {
    databaseError(
      "Could not record the email send result.",
      "email_send.attempt_update",
      error,
    );
  }
}

export async function listLeadEmailSendAttempts(
  inputLeadId: string,
): Promise<EmailSendAttempt[]> {
  const parsedLeadId = leadIdSchema.safeParse(inputLeadId);
  if (!parsedLeadId.success) {
    throw new AppError("The lead ID is invalid.", "INVALID_LEAD_ID", 400);
  }

  const context = await getOrganizationContext();
  assertCanManageEmailDrafts(context.role);
  const supabase = await createSupabaseServerClient();
  await loadLead(supabase, context.organizationId, parsedLeadId.data);

  const { data, error } = await supabase
    .from("email_send_attempts")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("lead_id", parsedLeadId.data)
    .order("created_at", { ascending: false });

  if (error) {
    databaseError(
      "Could not load email sending history.",
      "email_send.history_lookup",
      error,
    );
  }
  return (data as EmailSendAttempt[] | null) ?? [];
}

export async function sendApprovedEmailDraft(input: {
  draftId: unknown;
  confirmed: unknown;
}): Promise<EmailSendAttempt> {
  if (input.confirmed !== true && input.confirmed !== "true") {
    throw new AppError(
      "Confirm this email send before it is delivered.",
      "EMAIL_SEND_CONFIRMATION_REQUIRED",
      400,
    );
  }

  const parsedDraftId = emailDraftIdSchema.safeParse(input.draftId);
  if (!parsedDraftId.success) {
    throw new AppError(
      "The draft ID is invalid.",
      "INVALID_EMAIL_DRAFT_ID",
      400,
    );
  }

  const context = await getOrganizationContext();
  assertCanManageEmailDrafts(context.role);
  const userClient = await createSupabaseServerClient();
  const draft = await loadDraft(
    userClient,
    context.organizationId,
    parsedDraftId.data,
  );

  if (draft.status === "sent") {
    throw new AppError(
      "This email has already been sent.",
      "EMAIL_DRAFT_ALREADY_SENT",
      409,
    );
  }
  if (draft.status !== "approved") {
    throw new AppError(
      "Only an approved draft can be sent.",
      "EMAIL_DRAFT_NOT_APPROVED",
      409,
    );
  }

  const lead = await loadLead(
    userClient,
    context.organizationId,
    draft.lead_id,
  );
  const recipient = assertSafeEmailAddress(lead.email, "recipient");
  const existing = await loadLatestAttempt(
    userClient,
    context.organizationId,
    draft.id,
  );

  if (existing?.status === "sent") {
    throw new AppError(
      "This email has already been sent.",
      "EMAIL_DRAFT_ALREADY_SENT",
      409,
    );
  }
  if (existing?.status === "unknown") {
    throw new AppError(
      "The previous send result is unknown. Confirm delivery before sending again.",
      "EMAIL_SEND_RECONCILIATION_REQUIRED",
      409,
    );
  }
  if (existing?.status === "sending" || existing?.status === "pending") {
    const age = Date.now() - new Date(existing.updated_at).getTime();
    if (age < STALE_SENDING_MS) {
      throw new AppError(
        "This email is already being sent.",
        "EMAIL_SEND_IN_PROGRESS",
        409,
      );
    }
    await markAttempt(existing.id, context.organizationId, {
      status: "unknown",
      error_code: "EMAIL_SEND_STALE",
      error_message:
        "The previous send did not finish cleanly. Confirm delivery before sending again.",
    });
    throw new AppError(
      "The previous send result is unknown. Confirm delivery before sending again.",
      "EMAIL_SEND_RECONCILIATION_REQUIRED",
      409,
    );
  }

  const gmail = await getAuthorizedMemberGmailTokens();
  const mime = buildGmailMimeMessage({
    from: gmail.emailAddress,
    to: recipient,
    subject: draft.subject,
    body: draft.body,
  });

  const writer = serviceClient();
  const { data: claimed, error: claimError } = await writer
    .from("email_send_attempts")
    .insert({
      organization_id: context.organizationId,
      lead_id: draft.lead_id,
      email_draft_id: draft.id,
      gmail_connection_id: gmail.connectionId,
      sent_by: context.userId,
      sender_email: gmail.emailAddress,
      recipient,
      subject: draft.subject,
      status: "sending",
    })
    .select("*")
    .single();

  if (claimError || !claimed) {
    if (isUniqueViolation(claimError)) {
      throw new AppError(
        "This email is already being sent or has already been sent.",
        "EMAIL_SEND_IN_PROGRESS",
        409,
      );
    }
    databaseError(
      "Could not start the email send.",
      "email_send.claim_failed",
      claimError,
    );
  }

  const sendResult = await sendGmailRawMessage({
    accessToken: gmail.accessToken,
    raw: encodeGmailRawMessage(mime),
  });

  if (sendResult.outcome === "failed") {
    await markAttempt(claimed.id, context.organizationId, {
      status: "failed",
      error_code: sendResult.errorCode,
      error_message: sendResult.errorMessage,
    });
    throw new AppError(sendResult.errorMessage, sendResult.errorCode, 502);
  }

  if (sendResult.outcome === "unknown") {
    await markAttempt(claimed.id, context.organizationId, {
      status: "unknown",
      error_code: sendResult.errorCode,
      error_message: sendResult.errorMessage,
    });
    throw new AppError(sendResult.errorMessage, "EMAIL_SEND_UNKNOWN", 409);
  }

  const { data: completed, error: completeError } = await writer.rpc(
    "complete_approved_email_send",
    {
      p_attempt_id: claimed.id,
      p_provider_message_id: sendResult.messageId,
    },
  );

  if (completeError || completed !== true) {
    logger.error("email_send.complete_after_provider_accept");
    try {
      await markAttempt(claimed.id, context.organizationId, {
        status: "unknown",
        provider_message_id: sendResult.messageId,
        error_code: "EMAIL_SEND_RECONCILE",
        error_message:
          "Gmail accepted this message, but LeadFlow AI could not record it as sent. Do not send it again until delivery is confirmed.",
      });
    } catch {
      logger.error("email_send.reconcile_flag_failed");
    }
    throw new AppError(
      "Gmail accepted this message, but it could not be recorded as sent. Do not send it again until delivery is confirmed.",
      "EMAIL_SEND_UNKNOWN",
      409,
    );
  }

  const rfcMessageId = await fetchGmailRfcMessageId({
    accessToken: gmail.accessToken,
    messageId: sendResult.messageId,
  });
  await writer
    .from("email_send_attempts")
    .update({
      gmail_thread_id: sendResult.threadId,
      rfc_message_id: rfcMessageId,
    })
    .eq("id", claimed.id)
    .eq("organization_id", context.organizationId);

  const recorded = await loadLatestAttempt(
    userClient,
    context.organizationId,
    draft.id,
  );
  if (!recorded || recorded.status !== "sent") {
    throw new AppError(
      "The email was sent, but the recorded result could not be loaded.",
      "EMAIL_SEND_UNKNOWN",
      409,
    );
  }
  return recorded;
}

export async function reconcileUnknownEmailSend(input: {
  attemptId: unknown;
  decision: unknown;
  confirmed: unknown;
}): Promise<EmailSendAttempt> {
  if (input.confirmed !== true && input.confirmed !== "true") {
    throw new AppError(
      "Confirm the reconciliation decision before continuing.",
      "EMAIL_SEND_CONFIRMATION_REQUIRED",
      400,
    );
  }

  const attemptId = z.string().uuid().safeParse(input.attemptId);
  const decision = reconcileDecisionSchema.safeParse(input.decision);
  if (!attemptId.success || !decision.success) {
    throw new AppError(
      "Choose a valid reconciliation decision.",
      "EMAIL_SEND_RECONCILE_INVALID",
      400,
    );
  }

  const context = await getOrganizationContext();
  assertCanManageEmailDrafts(context.role);
  const userClient = await createSupabaseServerClient();
  const { data: attempt, error } = await userClient
    .from("email_send_attempts")
    .select("*")
    .eq("organization_id", context.organizationId)
    .eq("id", attemptId.data)
    .maybeSingle();

  if (error) {
    databaseError(
      "Could not load the send attempt.",
      "email_send.reconcile_lookup",
      error,
    );
  }
  if (!attempt) {
    throw new AppError("Send attempt not found.", "EMAIL_SEND_NOT_FOUND", 404);
  }
  if (attempt.status !== "unknown") {
    throw new AppError(
      "Only an unknown send can be reconciled.",
      "EMAIL_SEND_NOT_UNKNOWN",
      409,
    );
  }

  if (decision.data === "confirmed_not_sent") {
    await markAttempt(attempt.id, context.organizationId, {
      status: "failed",
      error_code: "USER_CONFIRMED_NOT_SENT",
      error_message:
        "A member confirmed this message was not delivered. A new send still requires explicit confirmation.",
    });
    const updated = await loadLatestAttempt(
      userClient,
      context.organizationId,
      attempt.email_draft_id,
    );
    if (!updated) {
      throw new AppError(
        "The reconciliation result could not be loaded.",
        "EMAIL_SEND_DATABASE_ERROR",
        500,
      );
    }
    return updated;
  }

  const messageId = attempt.provider_message_id ?? `reconciled:${attempt.id}`;
  const writer = serviceClient();
  const { data: completed, error: completeError } = await writer.rpc(
    "complete_approved_email_send",
    {
      p_attempt_id: attempt.id,
      p_provider_message_id: messageId,
    },
  );

  if (completeError || completed !== true) {
    databaseError(
      "The send could not be marked as delivered.",
      "email_send.reconcile_complete",
      completeError,
    );
  }

  const recorded = await loadLatestAttempt(
    userClient,
    context.organizationId,
    attempt.email_draft_id,
  );
  if (!recorded) {
    throw new AppError(
      "The reconciliation result could not be loaded.",
      "EMAIL_SEND_DATABASE_ERROR",
      500,
    );
  }
  return recorded;
}
