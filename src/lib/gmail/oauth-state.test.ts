import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors";
import {
  assertAllowedGmailRedirectUri,
  assertGmailOAuthStateMatch,
  createGmailOAuthState,
  createPkcePair,
  readGmailOAuthStateCookie,
  sanitizeGmailCallbackError,
} from "./oauth-state";

const userId = "30000000-0000-4000-8000-000000000003";
const organizationId = "10000000-0000-4000-8000-000000000001";

describe("gmail oauth state", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "unit-test-public-key";
    process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
    process.env.GOOGLE_CLIENT_ID = "google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret";
    process.env.GOOGLE_REDIRECT_URI =
      "http://localhost:3000/api/gmail/callback";
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  });

  afterEach(() => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_REDIRECT_URI;
    delete process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
  });

  it("round-trips a signed state cookie", () => {
    const created = createGmailOAuthState({ userId, organizationId });
    const parsed = readGmailOAuthStateCookie(created.cookieValue);
    expect(parsed.state).toBe(created.state);
    expect(parsed.userId).toBe(userId);
    expect(parsed.organizationId).toBe(organizationId);
  });

  it("rejects a tampered state cookie", () => {
    const created = createGmailOAuthState({ userId, organizationId });
    expect(() => readGmailOAuthStateCookie(`${created.cookieValue}x`)).toThrow(
      AppError,
    );
  });

  it("rejects a mismatched callback state", () => {
    const created = createGmailOAuthState({ userId, organizationId });
    const parsed = readGmailOAuthStateCookie(created.cookieValue);
    expect(() =>
      assertGmailOAuthStateMatch({
        expected: parsed,
        receivedState: "forged-state",
        userId,
        organizationId,
      }),
    ).toThrow("could not be verified");
  });

  it("rejects a callback for a different member", () => {
    const created = createGmailOAuthState({ userId, organizationId });
    const parsed = readGmailOAuthStateCookie(created.cookieValue);
    expect(() =>
      assertGmailOAuthStateMatch({
        expected: parsed,
        receivedState: created.state,
        userId: "30000000-0000-4000-8000-000000000099",
        organizationId,
      }),
    ).toThrow("signed-in member");
  });

  it("rejects an arbitrary redirect URI", () => {
    expect(() =>
      assertAllowedGmailRedirectUri("https://evil.example/callback"),
    ).toThrow(AppError);
  });

  it("accepts the configured callback URI", () => {
    expect(
      assertAllowedGmailRedirectUri("http://localhost:3000/api/gmail/callback"),
    ).toBe("http://localhost:3000/api/gmail/callback");
  });

  it("creates a PKCE S256 challenge", () => {
    const pair = createPkcePair();
    expect(pair.verifier.length).toBeGreaterThan(20);
    expect(pair.challenge.length).toBeGreaterThan(20);
    expect(pair.challenge).not.toBe(pair.verifier);
  });

  it("sanitizes callback errors without reflecting the raw value", () => {
    expect(sanitizeGmailCallbackError("access_denied")).toBe("gmail-denied");
    expect(sanitizeGmailCallbackError("<script>")).toBe("gmail-callback");
  });
});
