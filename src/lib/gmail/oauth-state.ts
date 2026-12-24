import "server-only";

import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { AppError } from "@/lib/errors";
import { getGmailOAuthEnv } from "@/lib/env";

export const GMAIL_OAUTH_STATE_COOKIE = "gmail_oauth_state";
export const GMAIL_OAUTH_VERIFIER_COOKIE = "gmail_oauth_verifier";
export const GMAIL_OAUTH_MAX_AGE_SECONDS = 600;

export type GmailOAuthStatePayload = {
  state: string;
  userId: string;
  organizationId: string;
  issuedAt: number;
};

function signingKey(): Buffer {
  return createHmac("sha256", getGmailOAuthEnv().GMAIL_TOKEN_ENCRYPTION_KEY)
    .update("leadflow-gmail-oauth-state")
    .digest();
}

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

function sign(payload: string): string {
  return createHmac("sha256", signingKey()).update(payload).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function createGmailOAuthState(input: {
  userId: string;
  organizationId: string;
}): { state: string; cookieValue: string } {
  const state = randomBytes(32).toString("base64url");
  const payload = encode(
    JSON.stringify({
      state,
      userId: input.userId,
      organizationId: input.organizationId,
      issuedAt: Date.now(),
    } satisfies GmailOAuthStatePayload),
  );
  return {
    state,
    cookieValue: `${payload}.${sign(payload)}`,
  };
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return {
    verifier,
    challenge: createHash("sha256").update(verifier).digest("base64url"),
  };
}

export function gmailOAuthCookieOptions(maxAge = GMAIL_OAUTH_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export function readGmailOAuthStateCookie(
  cookieValue: string | undefined,
): GmailOAuthStatePayload {
  if (!cookieValue) {
    throw new AppError(
      "The Gmail connection request expired. Start again from Settings.",
      "GMAIL_OAUTH_STATE_MISSING",
      400,
    );
  }

  const separator = cookieValue.lastIndexOf(".");
  if (separator <= 0) {
    throw new AppError(
      "The Gmail connection request could not be verified.",
      "GMAIL_OAUTH_STATE_INVALID",
      400,
    );
  }

  const payload = cookieValue.slice(0, separator);
  const signature = cookieValue.slice(separator + 1);
  if (!safeEqual(signature, sign(payload))) {
    throw new AppError(
      "The Gmail connection request could not be verified.",
      "GMAIL_OAUTH_STATE_INVALID",
      400,
    );
  }

  let parsed: GmailOAuthStatePayload;
  try {
    parsed = JSON.parse(decode(payload)) as GmailOAuthStatePayload;
  } catch {
    throw new AppError(
      "The Gmail connection request could not be verified.",
      "GMAIL_OAUTH_STATE_INVALID",
      400,
    );
  }

  if (
    typeof parsed.state !== "string" ||
    typeof parsed.userId !== "string" ||
    typeof parsed.organizationId !== "string" ||
    typeof parsed.issuedAt !== "number"
  ) {
    throw new AppError(
      "The Gmail connection request could not be verified.",
      "GMAIL_OAUTH_STATE_INVALID",
      400,
    );
  }

  if (Date.now() - parsed.issuedAt > GMAIL_OAUTH_MAX_AGE_SECONDS * 1000) {
    throw new AppError(
      "The Gmail connection request expired. Start again from Settings.",
      "GMAIL_OAUTH_STATE_EXPIRED",
      400,
    );
  }

  return parsed;
}

export function assertGmailOAuthStateMatch(input: {
  expected: GmailOAuthStatePayload;
  receivedState: string | null;
  userId: string;
  organizationId: string;
}): void {
  if (
    !input.receivedState ||
    !safeEqual(input.expected.state, input.receivedState)
  ) {
    throw new AppError(
      "The Gmail connection request could not be verified.",
      "GMAIL_OAUTH_STATE_MISMATCH",
      400,
    );
  }

  if (
    input.expected.userId !== input.userId ||
    input.expected.organizationId !== input.organizationId
  ) {
    throw new AppError(
      "The Gmail connection request does not match the signed-in member.",
      "GMAIL_OAUTH_STATE_USER_MISMATCH",
      403,
    );
  }
}

export function assertAllowedGmailRedirectUri(redirectUri: string): string {
  const env = getGmailOAuthEnv();
  let configured: URL;
  let site: URL;
  try {
    configured = new URL(redirectUri);
    site = new URL(env.NEXT_PUBLIC_SITE_URL);
  } catch {
    throw new AppError(
      "The Gmail redirect URI is invalid.",
      "GMAIL_REDIRECT_URI_INVALID",
      500,
    );
  }

  if (
    configured.origin !== site.origin ||
    configured.pathname !== "/api/gmail/callback" ||
    configured.search !== "" ||
    configured.hash !== ""
  ) {
    throw new AppError(
      "The Gmail redirect URI is not allowed.",
      "GMAIL_REDIRECT_URI_REJECTED",
      500,
    );
  }

  if (redirectUri !== env.GOOGLE_REDIRECT_URI) {
    throw new AppError(
      "The Gmail redirect URI is not allowed.",
      "GMAIL_REDIRECT_URI_REJECTED",
      500,
    );
  }

  return env.GOOGLE_REDIRECT_URI;
}

export function sanitizeGmailCallbackError(error: string | null): string {
  if (!error) {
    return "gmail-callback";
  }
  if (error === "access_denied") {
    return "gmail-denied";
  }
  return "gmail-callback";
}
