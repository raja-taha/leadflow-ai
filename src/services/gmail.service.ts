import "server-only";

import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  decryptGmailToken,
  encryptGmailToken,
  assertGmailEncryptionConfigured,
} from "@/lib/crypto/gmail-token-encryption";
import { getGmailOAuthEnv, isGmailConfigured } from "@/lib/env";
import { assertAllowedGmailRedirectUri } from "@/lib/gmail/oauth-state";
import { GMAIL_OAUTH_SCOPES, parseGrantedScopes } from "@/lib/gmail/scopes";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type {
  GmailConnectionPublic,
  GmailConnectionSummary,
} from "@/types/gmail";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const GMAIL_SEND_URL =
  "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";
export { GMAIL_OAUTH_SCOPES };
const TOKEN_REFRESH_SKEW_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_TRANSIENT_RETRIES = 3;

const PUBLIC_CONNECTION_COLUMNS =
  "id, organization_id, user_id, scope, provider, email_address, provider_account_id, token_expires_at, status, granted_scopes, history_id, last_sync_at, last_sync_error, sync_status, sync_locked_at, created_at, updated_at";

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  error?: string;
};

type GoogleIdentity = {
  sub: string;
  email: string;
  emailVerified: boolean;
};

export type GmailSendResult =
  | { outcome: "sent"; messageId: string; threadId: string | null }
  | { outcome: "failed"; errorCode: string; errorMessage: string }
  | { outcome: "unknown"; errorCode: string; errorMessage: string };

export type GmailApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      retryable: boolean;
      errorCode: string;
    };

function serviceClient() {
  try {
    return createSupabaseServiceClient();
  } catch {
    logger.error("gmail.service_role_unavailable");
    throw new AppError(
      "Gmail token storage is not configured.",
      "GMAIL_STORAGE_UNAVAILABLE",
      500,
    );
  }
}

async function googleFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function gmailApiGet<T>(
  accessToken: string,
  path: string,
): Promise<GmailApiResult<T>> {
  let lastStatus = 0;
  for (let attempt = 1; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
    let response: Response;
    try {
      response = await googleFetch(`${GMAIL_API_BASE}${path}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      lastStatus = 0;
      if (attempt < MAX_TRANSIENT_RETRIES) {
        await sleep(250 * attempt);
        continue;
      }
      return {
        ok: false,
        status: 0,
        retryable: true,
        errorCode: "GMAIL_API_NETWORK",
      };
    }

    lastStatus = response.status;
    if (response.ok) {
      return { ok: true, data: (await parseJson(response)) as T };
    }
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        status: response.status,
        retryable: false,
        errorCode: "GMAIL_PERMISSION_DENIED",
      };
    }
    if (response.status === 404) {
      return {
        ok: false,
        status: 404,
        retryable: false,
        errorCode: "GMAIL_NOT_FOUND",
      };
    }
    const retryable = response.status === 429 || response.status >= 500;
    if (retryable && attempt < MAX_TRANSIENT_RETRIES) {
      await sleep(250 * attempt);
      continue;
    }
    return {
      ok: false,
      status: response.status,
      retryable,
      errorCode: retryable ? "GMAIL_API_TRANSIENT" : "GMAIL_API_REJECTED",
    };
  }

  return {
    ok: false,
    status: lastStatus,
    retryable: true,
    errorCode: "GMAIL_API_TRANSIENT",
  };
}

export function buildGmailAuthorizationUrl(input: {
  state: string;
  codeChallenge: string;
}): string {
  const env = getGmailOAuthEnv();
  assertGmailEncryptionConfigured();
  const redirectUri = assertAllowedGmailRedirectUri(env.GOOGLE_REDIRECT_URI);
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GMAIL_OAUTH_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

async function parseJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await response.json();
    return value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function exchangeGmailAuthorizationCode(input: {
  code: string;
  codeVerifier: string;
}): Promise<{
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string;
  grantedScopes: string[];
}> {
  const env = getGmailOAuthEnv();
  const redirectUri = assertAllowedGmailRedirectUri(env.GOOGLE_REDIRECT_URI);
  let response: Response;
  try {
    response = await googleFetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: input.code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: input.codeVerifier,
      }),
    });
  } catch {
    logger.error("gmail.token_exchange_network");
    throw new AppError(
      "Gmail authorization could not be completed.",
      "GMAIL_TOKEN_EXCHANGE_FAILED",
      502,
    );
  }

  const payload = (await parseJson(response)) as TokenResponse;
  if (!response.ok || !payload.access_token) {
    logger.warn("gmail.token_exchange_rejected");
    throw new AppError(
      "Gmail authorization could not be completed.",
      "GMAIL_TOKEN_EXCHANGE_FAILED",
      400,
    );
  }

  const grantedScopes = parseGrantedScopes(payload.scope);
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt: new Date(
      Date.now() + Math.max(payload.expires_in ?? 3600, 60) * 1000,
    ).toISOString(),
    grantedScopes:
      grantedScopes.length > 0 ? grantedScopes : [...GMAIL_OAUTH_SCOPES],
  };
}

export async function refreshGmailAccessToken(refreshToken: string): Promise<{
  accessToken: string;
  expiresAt: string;
  refreshToken: string | null;
}> {
  const env = getGmailOAuthEnv();
  let response: Response;
  try {
    response = await googleFetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
  } catch {
    logger.error("gmail.token_refresh_network");
    throw new AppError(
      "The Gmail connection could not be refreshed.",
      "GMAIL_TOKEN_REFRESH_FAILED",
      502,
    );
  }

  const payload = (await parseJson(response)) as TokenResponse;
  if (!response.ok || !payload.access_token) {
    const revoked =
      payload.error === "invalid_grant" || payload.error === "invalid_client";
    logger.warn(
      revoked ? "gmail.token_refresh_revoked" : "gmail.token_refresh_rejected",
    );
    throw new AppError(
      revoked
        ? "Gmail access was revoked. Reconnect Gmail in Settings."
        : "The Gmail connection could not be refreshed.",
      revoked ? "GMAIL_PERMISSION_REVOKED" : "GMAIL_TOKEN_REFRESH_FAILED",
      revoked ? 409 : 502,
    );
  }

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt: new Date(
      Date.now() + Math.max(payload.expires_in ?? 3600, 60) * 1000,
    ).toISOString(),
  };
}

export async function fetchGoogleAccountIdentity(
  accessToken: string,
): Promise<GoogleIdentity> {
  let response: Response;
  try {
    response = await googleFetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    logger.error("gmail.identity_network");
    throw new AppError(
      "The Google account identity could not be loaded.",
      "GMAIL_IDENTITY_FAILED",
      502,
    );
  }

  const payload = await parseJson(response);
  const email = typeof payload.email === "string" ? payload.email : "";
  const sub = typeof payload.sub === "string" ? payload.sub : "";
  const emailVerified = payload.email_verified === true;
  if (!response.ok || !email || !sub || !emailVerified) {
    throw new AppError(
      "The Google account identity could not be verified.",
      "GMAIL_IDENTITY_FAILED",
      400,
    );
  }

  return { sub, email: email.trim().toLowerCase(), emailVerified };
}

export async function sendGmailRawMessage(input: {
  accessToken: string;
  raw: string;
}): Promise<GmailSendResult> {
  let response: Response;
  try {
    response = await googleFetch(GMAIL_SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: input.raw }),
    });
  } catch {
    logger.error("gmail.send_network");
    return {
      outcome: "unknown",
      errorCode: "GMAIL_SEND_AMBIGUOUS",
      errorMessage:
        "The send result is unknown. Confirm whether the email was delivered before trying again.",
    };
  }

  const payload = await parseJson(response);
  if (response.ok) {
    const messageId = typeof payload.id === "string" ? payload.id : "";
    const threadId =
      typeof payload.threadId === "string" ? payload.threadId : null;
    if (!messageId) {
      return {
        outcome: "unknown",
        errorCode: "GMAIL_SEND_MISSING_ID",
        errorMessage:
          "Gmail accepted the request without a message ID. Confirm delivery before sending again.",
      };
    }
    return { outcome: "sent", messageId, threadId };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      outcome: "failed",
      errorCode: "GMAIL_PERMISSION_DENIED",
      errorMessage: "Gmail rejected the send. Reconnect Gmail and try again.",
    };
  }

  if (
    response.status >= 400 &&
    response.status < 500 &&
    response.status !== 408
  ) {
    return {
      outcome: "failed",
      errorCode: "GMAIL_SEND_REJECTED",
      errorMessage:
        "Gmail rejected this email. Review the draft and try again.",
    };
  }

  return {
    outcome: "unknown",
    errorCode: "GMAIL_SEND_AMBIGUOUS",
    errorMessage:
      "The send result is unknown. Confirm whether the email was delivered before trying again.",
  };
}

export async function revokeGoogleToken(token: string): Promise<void> {
  try {
    await googleFetch(GOOGLE_REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    });
  } catch {
    logger.warn("gmail.revoke_network");
  }
}

export async function getCurrentMemberGmailConnection(): Promise<GmailConnectionSummary> {
  if (!isGmailConfigured()) {
    return {
      connected: false,
      emailAddress: null,
      status: "unconfigured",
      grantedScopes: [],
      needsReauthorization: false,
      lastSyncAt: null,
      lastSyncError: null,
      syncStatus: null,
    };
  }

  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("gmail_connections")
    .select(PUBLIC_CONNECTION_COLUMNS)
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId)
    .eq("scope", "member")
    .maybeSingle();

  if (error) {
    logger.warn(
      error.code
        ? `gmail.connection_lookup_failed:${error.code}`
        : "gmail.connection_lookup_failed",
    );
    return {
      connected: false,
      emailAddress: null,
      status: "unavailable",
      grantedScopes: [],
      needsReauthorization: false,
      lastSyncAt: null,
      lastSyncError: null,
      syncStatus: null,
    };
  }

  const connection = data as GmailConnectionPublic | null;
  const grantedScopes = connection?.granted_scopes ?? [];
  return {
    connected: connection?.status === "connected",
    emailAddress: connection?.email_address ?? null,
    status: connection?.status ?? "disconnected",
    grantedScopes,
    needsReauthorization:
      connection?.status === "connected" &&
      !grantedScopes.includes("https://www.googleapis.com/auth/gmail.readonly"),
    lastSyncAt: connection?.last_sync_at ?? null,
    lastSyncError: connection?.last_sync_error ?? null,
    syncStatus: connection?.sync_status ?? null,
  };
}

export async function persistGmailConnection(input: {
  organizationId: string;
  userId: string;
  emailAddress: string;
  providerAccountId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  grantedScopes?: string[];
}): Promise<void> {
  const supabase = serviceClient();
  const values = {
    email_address: input.emailAddress,
    provider_account_id: input.providerAccountId,
    encrypted_access_token: encryptGmailToken(input.accessToken),
    encrypted_refresh_token: encryptGmailToken(input.refreshToken),
    token_expires_at: input.expiresAt,
    status: "connected" as const,
    granted_scopes: input.grantedScopes ?? [],
  };

  const { data: existing, error: lookupError } = await supabase
    .from("gmail_connections")
    .select("id")
    .eq("organization_id", input.organizationId)
    .eq("user_id", input.userId)
    .eq("scope", "member")
    .maybeSingle();

  if (lookupError) {
    logger.error(
      lookupError.code
        ? `gmail.connection_persist_failed:${lookupError.code}`
        : "gmail.connection_persist_failed",
    );
    throw new AppError(
      "The Gmail connection could not be saved.",
      "GMAIL_CONNECTION_SAVE_FAILED",
      500,
    );
  }

  const { error } = existing
    ? await supabase
        .from("gmail_connections")
        .update(values)
        .eq("id", existing.id)
        .eq("organization_id", input.organizationId)
        .eq("user_id", input.userId)
    : await supabase.from("gmail_connections").insert({
        organization_id: input.organizationId,
        user_id: input.userId,
        scope: "member",
        provider: "gmail",
        ...values,
      });

  if (error) {
    logger.error(
      error.code
        ? `gmail.connection_persist_failed:${error.code}`
        : "gmail.connection_persist_failed",
    );
    throw new AppError(
      "The Gmail connection could not be saved.",
      "GMAIL_CONNECTION_SAVE_FAILED",
      500,
    );
  }
}

export async function disconnectCurrentMemberGmail(): Promise<void> {
  const context = await getOrganizationContext();
  const userClient = await createSupabaseServerClient();
  const { data: visible, error: lookupError } = await userClient
    .from("gmail_connections")
    .select(PUBLIC_CONNECTION_COLUMNS)
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId)
    .eq("scope", "member")
    .maybeSingle();

  if (lookupError) {
    throw new AppError(
      "The Gmail connection could not be loaded.",
      "GMAIL_CONNECTION_LOOKUP_FAILED",
      500,
    );
  }
  if (!visible) {
    return;
  }

  const supabase = serviceClient();
  const { data: secretRow, error: secretError } = await supabase
    .from("gmail_connections")
    .select("id, encrypted_refresh_token, encrypted_access_token")
    .eq("id", visible.id)
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId)
    .maybeSingle();

  if (secretError) {
    throw new AppError(
      "The Gmail connection could not be disconnected.",
      "GMAIL_DISCONNECT_FAILED",
      500,
    );
  }

  const tokenToRevoke = secretRow?.encrypted_refresh_token
    ? decryptGmailToken(secretRow.encrypted_refresh_token)
    : secretRow?.encrypted_access_token
      ? decryptGmailToken(secretRow.encrypted_access_token)
      : null;
  if (tokenToRevoke) {
    await revokeGoogleToken(tokenToRevoke);
  }

  const { error: deleteError } = await supabase
    .from("gmail_connections")
    .delete()
    .eq("id", visible.id)
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId);

  if (deleteError) {
    throw new AppError(
      "The Gmail connection could not be disconnected.",
      "GMAIL_DISCONNECT_FAILED",
      500,
    );
  }
}

export async function getAuthorizedMemberGmailTokens(): Promise<{
  connectionId: string;
  emailAddress: string;
  accessToken: string;
}> {
  const context = await getOrganizationContext();
  const userClient = await createSupabaseServerClient();
  const { data: visible, error } = await userClient
    .from("gmail_connections")
    .select(PUBLIC_CONNECTION_COLUMNS)
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId)
    .eq("scope", "member")
    .maybeSingle();

  if (error) {
    throw new AppError(
      "The Gmail connection could not be loaded.",
      "GMAIL_CONNECTION_LOOKUP_FAILED",
      500,
    );
  }

  const connection = visible as GmailConnectionPublic | null;
  if (!connection || connection.status !== "connected") {
    throw new AppError(
      "Connect Gmail in Settings before sending email.",
      "GMAIL_NOT_CONNECTED",
      409,
    );
  }

  const supabase = serviceClient();
  const { data: secretRow, error: secretError } = await supabase
    .from("gmail_connections")
    .select(
      "id, email_address, encrypted_access_token, encrypted_refresh_token, token_expires_at, status",
    )
    .eq("id", connection.id)
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId)
    .maybeSingle();

  if (
    secretError ||
    !secretRow?.encrypted_access_token ||
    !secretRow.encrypted_refresh_token
  ) {
    throw new AppError(
      "The Gmail connection could not be loaded.",
      "GMAIL_CONNECTION_LOOKUP_FAILED",
      500,
    );
  }

  let accessToken = decryptGmailToken(secretRow.encrypted_access_token);
  const refreshToken = decryptGmailToken(secretRow.encrypted_refresh_token);
  const expiresAt = secretRow.token_expires_at
    ? new Date(secretRow.token_expires_at).getTime()
    : 0;

  if (expiresAt - TOKEN_REFRESH_SKEW_MS <= Date.now()) {
    try {
      const refreshed = await refreshGmailAccessToken(refreshToken);
      accessToken = refreshed.accessToken;
      const { error: updateError } = await supabase
        .from("gmail_connections")
        .update({
          encrypted_access_token: encryptGmailToken(refreshed.accessToken),
          encrypted_refresh_token: encryptGmailToken(
            refreshed.refreshToken ?? refreshToken,
          ),
          token_expires_at: refreshed.expiresAt,
          status: "connected",
        })
        .eq("id", secretRow.id)
        .eq("organization_id", context.organizationId)
        .eq("user_id", context.userId);
      if (updateError) {
        logger.error("gmail.token_refresh_persist_failed");
      }
    } catch (refreshError) {
      if (
        refreshError instanceof AppError &&
        refreshError.code === "GMAIL_PERMISSION_REVOKED"
      ) {
        await supabase
          .from("gmail_connections")
          .update({
            status: "revoked",
            encrypted_access_token: null,
            encrypted_refresh_token: null,
          })
          .eq("id", secretRow.id)
          .eq("organization_id", context.organizationId)
          .eq("user_id", context.userId);
      }
      throw refreshError;
    }
  }

  return {
    connectionId: secretRow.id,
    emailAddress: secretRow.email_address,
    accessToken,
  };
}

export async function completeGmailOAuthConnection(input: {
  code: string;
  codeVerifier: string;
}): Promise<void> {
  const context = await getOrganizationContext();
  const tokens = await exchangeGmailAuthorizationCode(input);
  const identity = await fetchGoogleAccountIdentity(tokens.accessToken);

  let refreshToken = tokens.refreshToken;
  if (!refreshToken) {
    const supabase = serviceClient();
    const { data: existing } = await supabase
      .from("gmail_connections")
      .select("encrypted_refresh_token")
      .eq("organization_id", context.organizationId)
      .eq("user_id", context.userId)
      .eq("scope", "member")
      .maybeSingle();
    if (existing?.encrypted_refresh_token) {
      refreshToken = decryptGmailToken(existing.encrypted_refresh_token);
    }
  }

  if (!refreshToken) {
    throw new AppError(
      "Google did not return a refresh token. Reconnect Gmail and grant offline access.",
      "GMAIL_REFRESH_TOKEN_MISSING",
      400,
    );
  }

  await persistGmailConnection({
    organizationId: context.organizationId,
    userId: context.userId,
    emailAddress: identity.email,
    providerAccountId: identity.sub,
    accessToken: tokens.accessToken,
    refreshToken,
    expiresAt: tokens.expiresAt,
    grantedScopes: tokens.grantedScopes,
  });
}

export async function fetchGmailRfcMessageId(input: {
  accessToken: string;
  messageId: string;
}): Promise<string | null> {
  const result = await gmailApiGet<{
    payload?: { headers?: Array<{ name?: string; value?: string }> };
  }>(
    input.accessToken,
    `/messages/${encodeURIComponent(input.messageId)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=Message-Id`,
  );
  if (!result.ok) {
    return null;
  }
  const headers = result.data.payload?.headers ?? [];
  const match = headers.find((header) =>
    ["message-id", "message-id".toLowerCase()].includes(
      header.name?.toLowerCase() ?? "",
    ),
  );
  return match?.value?.trim() || null;
}

export async function getServiceGmailAccessToken(connection: {
  id: string;
  organization_id: string;
  user_id: string | null;
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  token_expires_at: string | null;
}): Promise<string> {
  if (
    !connection.encrypted_access_token ||
    !connection.encrypted_refresh_token
  ) {
    throw new AppError(
      "The Gmail connection could not be loaded.",
      "GMAIL_CONNECTION_LOOKUP_FAILED",
      500,
    );
  }

  let accessToken = decryptGmailToken(connection.encrypted_access_token);
  const refreshToken = decryptGmailToken(connection.encrypted_refresh_token);
  const expiresAt = connection.token_expires_at
    ? new Date(connection.token_expires_at).getTime()
    : 0;
  const supabase = serviceClient();

  if (expiresAt - TOKEN_REFRESH_SKEW_MS <= Date.now()) {
    try {
      const refreshed = await refreshGmailAccessToken(refreshToken);
      accessToken = refreshed.accessToken;
      await supabase
        .from("gmail_connections")
        .update({
          encrypted_access_token: encryptGmailToken(refreshed.accessToken),
          encrypted_refresh_token: encryptGmailToken(
            refreshed.refreshToken ?? refreshToken,
          ),
          token_expires_at: refreshed.expiresAt,
          status: "connected",
        })
        .eq("id", connection.id)
        .eq("organization_id", connection.organization_id);
    } catch (refreshError) {
      if (
        refreshError instanceof AppError &&
        refreshError.code === "GMAIL_PERMISSION_REVOKED"
      ) {
        await supabase
          .from("gmail_connections")
          .update({
            status: "revoked",
            encrypted_access_token: null,
            encrypted_refresh_token: null,
            last_sync_error: "Gmail access was revoked. Reconnect Gmail.",
            sync_status: "error",
          })
          .eq("id", connection.id)
          .eq("organization_id", connection.organization_id);
      }
      throw refreshError;
    }
  }

  return accessToken;
}
