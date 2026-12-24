import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getGmailSyncEnv } from "@/lib/env";
import { hasGmailReadonlyScope } from "@/lib/gmail/scopes";
import {
  isIgnorableInboundSender,
  parseGmailMessage,
  type GmailMessagePayload,
} from "@/lib/gmail/message-parse";
import { matchInboundReply } from "@/lib/gmail/reply-match";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createNotification } from "@/services/notification.service";
import {
  gmailApiGet,
  getAuthorizedMemberGmailTokens,
  getServiceGmailAccessToken,
} from "@/services/gmail.service";

const LOCK_STALE_MS = 10 * 60 * 1000;
const DEFAULT_BATCH_LIMIT = 25;

type ConnectionRow = {
  id: string;
  organization_id: string;
  user_id: string | null;
  email_address: string;
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  token_expires_at: string | null;
  granted_scopes: string[] | null;
  history_id: string | null;
  status: string;
  sync_status: string;
  sync_locked_at: string | null;
};

export type GmailSyncResult = {
  processed: number;
  matched: number;
  unmatched: number;
  skipped: number;
  recovered: boolean;
};

function secretsMatch(provided: string, expected: string): boolean {
  const left = createHash("sha256").update(provided).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

export function assertGmailSyncCronSecret(headerValue: string | null): void {
  let expected: string;
  try {
    expected = getGmailSyncEnv().cronSecret;
  } catch {
    throw new AppError(
      "Gmail synchronization is not configured.",
      "GMAIL_SYNC_CRON_UNAVAILABLE",
      503,
    );
  }
  const token = headerValue?.startsWith("Bearer ")
    ? headerValue.slice("Bearer ".length)
    : "";
  if (!token || !secretsMatch(token, expected)) {
    throw new AppError("Unauthorized.", "GMAIL_SYNC_CRON_UNAUTHORIZED", 401);
  }
}

function serviceClient(): SupabaseClient<Database> {
  return createSupabaseServiceClient();
}

function batchLimit(): number {
  try {
    return getGmailSyncEnv().batchLimit;
  } catch {
    return DEFAULT_BATCH_LIMIT;
  }
}

async function claimConnectionLock(
  supabase: SupabaseClient<Database>,
  connection: ConnectionRow,
): Promise<boolean> {
  const staleBefore = new Date(Date.now() - LOCK_STALE_MS).toISOString();
  const { data, error } = await supabase
    .from("gmail_connections")
    .update({
      sync_status: "syncing",
      sync_locked_at: new Date().toISOString(),
    })
    .eq("id", connection.id)
    .eq("organization_id", connection.organization_id)
    .or(
      `sync_status.neq.syncing,sync_locked_at.is.null,sync_locked_at.lt.${staleBefore}`,
    )
    .select("id")
    .maybeSingle();

  if (error) {
    logger.error("gmail_sync.lock_failed");
    throw new AppError(
      "Gmail synchronization could not start.",
      "GMAIL_SYNC_LOCK_FAILED",
      500,
    );
  }
  return Boolean(data);
}

async function releaseLock(
  supabase: SupabaseClient<Database>,
  connection: ConnectionRow,
  values: Database["public"]["Tables"]["gmail_connections"]["Update"],
): Promise<void> {
  await supabase
    .from("gmail_connections")
    .update({
      sync_status: "idle",
      sync_locked_at: null,
      ...values,
    })
    .eq("id", connection.id)
    .eq("organization_id", connection.organization_id);
}

async function loadOutbound(
  supabase: SupabaseClient<Database>,
  organizationId: string,
) {
  const { data, error } = await supabase
    .from("email_send_attempts")
    .select(
      "id, lead_id, gmail_thread_id, rfc_message_id, provider_message_id, status",
    )
    .eq("organization_id", organizationId)
    .eq("status", "sent");
  if (error) {
    throw new AppError(
      "Could not load outbound email history.",
      "GMAIL_SYNC_DATABASE_ERROR",
      500,
    );
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    leadId: row.lead_id,
    gmailThreadId: row.gmail_thread_id,
    rfcMessageId: row.rfc_message_id,
    providerMessageId: row.provider_message_id,
  }));
}

async function loadLeads(
  supabase: SupabaseClient<Database>,
  organizationId: string,
) {
  const { data, error } = await supabase
    .from("leads")
    .select("id, email, assigned_to, name")
    .eq("organization_id", organizationId);
  if (error) {
    throw new AppError(
      "Could not load leads for reply matching.",
      "GMAIL_SYNC_DATABASE_ERROR",
      500,
    );
  }
  return data ?? [];
}

async function recordConfirmedReply(input: {
  supabase: SupabaseClient<Database>;
  organizationId: string;
  leadId: string;
  leadName: string;
  assignedTo: string | null;
  connectionUserId: string | null;
  messageTimestamp: string;
}): Promise<void> {
  await input.supabase
    .from("leads")
    .update({
      last_inbound_at: input.messageTimestamp,
      has_replied: true,
    })
    .eq("organization_id", input.organizationId)
    .eq("id", input.leadId);

  const { data: pendingTasks } = await input.supabase
    .from("followup_tasks")
    .select("id, title, assigned_to")
    .eq("organization_id", input.organizationId)
    .eq("lead_id", input.leadId)
    .eq("status", "pending");

  if ((pendingTasks ?? []).length > 0) {
    await input.supabase
      .from("followup_tasks")
      .update({
        status: "paused",
        paused_at: new Date().toISOString(),
        pause_reason: "Paused because the lead replied.",
      })
      .eq("organization_id", input.organizationId)
      .eq("lead_id", input.leadId)
      .eq("status", "pending");
  }

  const recipients = new Set<string>();
  if (input.assignedTo) {
    recipients.add(input.assignedTo);
  }
  if (input.connectionUserId) {
    recipients.add(input.connectionUserId);
  }

  for (const userId of recipients) {
    await createNotification(input.supabase, {
      organizationId: input.organizationId,
      userId,
      taskId: pendingTasks?.[0]?.id ?? null,
      kind: "lead_replied",
      title: "Lead replied",
      body: `${input.leadName} replied. Review the conversation and paused follow-ups.`,
    });
  }
}

async function processMessageId(input: {
  supabase: SupabaseClient<Database>;
  connection: ConnectionRow;
  accessToken: string;
  messageId: string;
  outbound: Awaited<ReturnType<typeof loadOutbound>>;
  leads: Awaited<ReturnType<typeof loadLeads>>;
}): Promise<"matched" | "unmatched" | "skipped" | "duplicate"> {
  const existing = await input.supabase
    .from("inbound_emails")
    .select("id")
    .eq("gmail_connection_id", input.connection.id)
    .eq("gmail_message_id", input.messageId)
    .maybeSingle();
  if (existing.data) {
    return "duplicate";
  }

  const fetched = await gmailApiGet<GmailMessagePayload>(
    input.accessToken,
    `/messages/${encodeURIComponent(input.messageId)}?format=full`,
  );
  if (!fetched.ok) {
    if (fetched.status === 404) {
      return "skipped";
    }
    throw new AppError(
      "Gmail messages could not be retrieved.",
      fetched.errorCode,
      fetched.retryable ? 503 : 502,
    );
  }

  const parsed = parseGmailMessage(fetched.data);
  if (!parsed) {
    return "skipped";
  }
  if (
    parsed.senderEmail === input.connection.email_address ||
    parsed.autoSubmitted ||
    isIgnorableInboundSender(parsed.senderEmail)
  ) {
    await input.supabase.from("inbound_emails").insert({
      organization_id: input.connection.organization_id,
      gmail_connection_id: input.connection.id,
      gmail_message_id: parsed.gmailMessageId,
      gmail_thread_id: parsed.gmailThreadId,
      sender_email: parsed.senderEmail,
      recipient_email: parsed.recipientEmail,
      subject: parsed.subject,
      message_timestamp: parsed.messageTimestamp,
      body_text: parsed.bodyText,
      in_reply_to: parsed.inReplyTo,
      reference_ids: parsed.referenceIds,
      rfc_message_id: parsed.rfcMessageId,
      processing_status: "skipped",
    });
    return "skipped";
  }

  const match = matchInboundReply({
    senderEmail: parsed.senderEmail,
    threadId: parsed.gmailThreadId,
    inReplyTo: parsed.inReplyTo,
    references: parsed.referenceIds,
    outbound: input.outbound,
    leads: input.leads.map((lead) => ({ id: lead.id, email: lead.email })),
  });

  const matched = match.status === "matched";
  const { error } = await input.supabase.from("inbound_emails").insert({
    organization_id: input.connection.organization_id,
    gmail_connection_id: input.connection.id,
    gmail_message_id: parsed.gmailMessageId,
    gmail_thread_id: parsed.gmailThreadId,
    sender_email: parsed.senderEmail,
    recipient_email: parsed.recipientEmail,
    subject: parsed.subject,
    message_timestamp: parsed.messageTimestamp,
    body_text: parsed.bodyText,
    in_reply_to: parsed.inReplyTo,
    reference_ids: parsed.referenceIds,
    rfc_message_id: parsed.rfcMessageId,
    lead_id: matched ? match.leadId : null,
    associated_send_attempt_id: matched ? match.sendAttemptId : null,
    match_method: matched ? match.method : null,
    processing_status: matched ? "matched" : "unmatched",
  });

  if (error?.code === "23505") {
    return "duplicate";
  }
  if (error) {
    logger.error("gmail_sync.inbound_insert_failed");
    throw new AppError(
      "An inbound email could not be stored.",
      "GMAIL_SYNC_DATABASE_ERROR",
      500,
    );
  }

  if (matched) {
    const lead = input.leads.find((item) => item.id === match.leadId);
    await recordConfirmedReply({
      supabase: input.supabase,
      organizationId: input.connection.organization_id,
      leadId: match.leadId,
      leadName: lead?.name ?? "A lead",
      assignedTo: lead?.assigned_to ?? null,
      connectionUserId: input.connection.user_id,
      messageTimestamp: parsed.messageTimestamp,
    });
    return "matched";
  }

  return "unmatched";
}

async function collectHistoryMessageIds(
  accessToken: string,
  startHistoryId: string,
): Promise<
  | { expired: true }
  | { expired: false; messageIds: string[]; historyId: string | null }
> {
  const messageIds: string[] = [];
  let pageToken: string | undefined;
  let latestHistoryId: string | null = startHistoryId;

  do {
    const params = new URLSearchParams({
      startHistoryId,
      historyTypes: "messageAdded",
      maxResults: "100",
    });
    if (pageToken) {
      params.set("pageToken", pageToken);
    }
    const result = await gmailApiGet<{
      history?: Array<{
        id?: string;
        messagesAdded?: Array<{ message?: { id?: string } }>;
      }>;
      nextPageToken?: string;
      historyId?: string;
    }>(accessToken, `/history?${params.toString()}`);

    if (!result.ok && result.status === 404) {
      return { expired: true };
    }
    if (!result.ok) {
      throw new AppError(
        "Gmail history could not be retrieved.",
        result.errorCode,
        result.retryable ? 503 : 502,
      );
    }

    for (const entry of result.data.history ?? []) {
      if (entry.id) {
        latestHistoryId = entry.id;
      }
      for (const added of entry.messagesAdded ?? []) {
        const id = added.message?.id;
        if (id && !messageIds.includes(id)) {
          messageIds.push(id);
        }
      }
    }
    pageToken = result.data.nextPageToken;
    if (result.data.historyId) {
      latestHistoryId = result.data.historyId;
    }
  } while (pageToken);

  return { expired: false, messageIds, historyId: latestHistoryId };
}

async function recoverMessageIds(
  accessToken: string,
  limit: number,
): Promise<{ messageIds: string[]; historyId: string | null }> {
  const listed = await gmailApiGet<{
    messages?: Array<{ id?: string }>;
  }>(accessToken, `/messages?maxResults=${limit}&labelIds=INBOX`);
  if (!listed.ok) {
    throw new AppError(
      "Gmail recovery listing failed.",
      listed.errorCode,
      listed.retryable ? 503 : 502,
    );
  }
  const profile = await gmailApiGet<{ historyId?: string }>(
    accessToken,
    "/profile",
  );
  return {
    messageIds: (listed.data.messages ?? [])
      .map((item) => item.id)
      .filter((id): id is string => Boolean(id)),
    historyId: profile.ok ? (profile.data.historyId ?? null) : null,
  };
}

export async function syncGmailConnection(
  connection: ConnectionRow,
  accessToken: string,
): Promise<GmailSyncResult> {
  const supabase = serviceClient();
  const claimed = await claimConnectionLock(supabase, connection);
  if (!claimed) {
    throw new AppError(
      "Gmail synchronization is already running for this account.",
      "GMAIL_SYNC_IN_PROGRESS",
      409,
    );
  }

  const result: GmailSyncResult = {
    processed: 0,
    matched: 0,
    unmatched: 0,
    skipped: 0,
    recovered: false,
  };

  try {
    if (!hasGmailReadonlyScope(connection.granted_scopes)) {
      throw new AppError(
        "Reconnect Gmail to grant inbox read access before synchronizing.",
        "GMAIL_REAUTH_REQUIRED",
        409,
      );
    }

    const limit = batchLimit();
    let historyId = connection.history_id;
    let messageIds: string[] = [];

    if (!historyId) {
      const profile = await gmailApiGet<{ historyId?: string }>(
        accessToken,
        "/profile",
      );
      if (!profile.ok || !profile.data.historyId) {
        throw new AppError(
          "Gmail synchronization could not read the mailbox cursor.",
          "GMAIL_SYNC_CURSOR_FAILED",
          502,
        );
      }
      await releaseLock(supabase, connection, {
        history_id: profile.data.historyId,
        last_sync_at: new Date().toISOString(),
        last_sync_error: null,
        sync_status: "idle",
      });
      return result;
    }

    const history = await collectHistoryMessageIds(accessToken, historyId);
    if (history.expired) {
      result.recovered = true;
      const recovered = await recoverMessageIds(accessToken, limit);
      messageIds = recovered.messageIds;
      historyId = recovered.historyId;
    } else {
      messageIds = history.messageIds;
      historyId = history.historyId;
    }

    const outbound = await loadOutbound(supabase, connection.organization_id);
    const leads = await loadLeads(supabase, connection.organization_id);
    let remaining = false;

    for (const [index, messageId] of messageIds.entries()) {
      const outcome = await processMessageId({
        supabase,
        connection,
        accessToken,
        messageId,
        outbound,
        leads,
      });
      if (outcome === "duplicate") {
        continue;
      }
      result.processed += 1;
      if (outcome === "matched") result.matched += 1;
      if (outcome === "unmatched") result.unmatched += 1;
      if (outcome === "skipped") result.skipped += 1;
      if (result.processed >= limit && index < messageIds.length - 1) {
        remaining = true;
        break;
      }
    }

    await releaseLock(supabase, connection, {
      history_id: remaining ? connection.history_id : historyId,
      last_sync_at: new Date().toISOString(),
      last_sync_error: null,
      sync_status: "idle",
    });
    return result;
  } catch (error) {
    const message =
      error instanceof AppError
        ? error.message
        : "Gmail synchronization failed.";
    await supabase
      .from("gmail_connections")
      .update({
        sync_status: "error",
        sync_locked_at: null,
        last_sync_error: message.slice(0, 500),
      })
      .eq("id", connection.id)
      .eq("organization_id", connection.organization_id);
    throw error;
  }
}

async function loadConnectionForSync(
  supabase: SupabaseClient<Database>,
  filters: { organizationId?: string; userId?: string; connectionId?: string },
): Promise<ConnectionRow> {
  let query = supabase
    .from("gmail_connections")
    .select(
      "id, organization_id, user_id, email_address, encrypted_access_token, encrypted_refresh_token, token_expires_at, granted_scopes, history_id, status, sync_status, sync_locked_at",
    )
    .eq("status", "connected");
  if (filters.connectionId) {
    query = query.eq("id", filters.connectionId);
  }
  if (filters.organizationId) {
    query = query.eq("organization_id", filters.organizationId);
  }
  if (filters.userId) {
    query = query.eq("user_id", filters.userId);
  }
  const { data, error } = await query.maybeSingle();
  if (error || !data) {
    throw new AppError(
      "Connect Gmail in Settings before synchronizing.",
      "GMAIL_NOT_CONNECTED",
      409,
    );
  }
  return data as ConnectionRow;
}

export async function syncCurrentMemberGmail(): Promise<GmailSyncResult> {
  const context = await getOrganizationContext();
  const userClient = await createSupabaseServerClient();
  const { data: visible, error } = await userClient
    .from("gmail_connections")
    .select("id")
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId)
    .eq("scope", "member")
    .maybeSingle();
  if (error || !visible) {
    throw new AppError(
      "Connect Gmail in Settings before synchronizing.",
      "GMAIL_NOT_CONNECTED",
      409,
    );
  }

  await getAuthorizedMemberGmailTokens();
  const supabase = serviceClient();
  const connection = await loadConnectionForSync(supabase, {
    organizationId: context.organizationId,
    userId: context.userId,
    connectionId: visible.id,
  });
  const accessToken = await getServiceGmailAccessToken(connection);
  return syncGmailConnection(connection, accessToken);
}

export async function processGmailSyncJobs(): Promise<{
  connectionsProcessed: number;
  failures: number;
}> {
  const supabase = serviceClient();
  const { data, error } = await supabase
    .from("gmail_connections")
    .select(
      "id, organization_id, user_id, email_address, encrypted_access_token, encrypted_refresh_token, token_expires_at, granted_scopes, history_id, status, sync_status, sync_locked_at",
    )
    .eq("status", "connected")
    .limit(50);
  if (error) {
    throw new AppError(
      "Gmail connections could not be loaded.",
      "GMAIL_SYNC_DATABASE_ERROR",
      500,
    );
  }

  let connectionsProcessed = 0;
  let failures = 0;
  for (const connection of (data ?? []) as ConnectionRow[]) {
    try {
      const accessToken = await getServiceGmailAccessToken(connection);
      await syncGmailConnection(connection, accessToken);
      connectionsProcessed += 1;
    } catch (syncError) {
      failures += 1;
      logger.warn(
        syncError instanceof AppError
          ? `gmail_sync.connection_failed:${syncError.code}`
          : "gmail_sync.connection_failed",
      );
    }
  }
  return { connectionsProcessed, failures };
}
