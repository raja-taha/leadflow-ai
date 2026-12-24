import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  createSupabaseServiceClient: vi.fn(),
  getOrganizationContext: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("@/lib/supabase/service", () => ({
  createSupabaseServiceClient: mocks.createSupabaseServiceClient,
}));
vi.mock("@/lib/security/organization-context", () => ({
  getOrganizationContext: mocks.getOrganizationContext,
}));

import { AppError } from "@/lib/errors";
import { encryptGmailToken } from "@/lib/crypto/gmail-token-encryption";
import {
  buildGmailAuthorizationUrl,
  getAuthorizedMemberGmailTokens,
  gmailApiGet,
  refreshGmailAccessToken,
  sendGmailRawMessage,
} from "./gmail.service";

const organizationId = "10000000-0000-4000-8000-000000000001";
const otherOrganizationId = "10000000-0000-4000-8000-000000000099";
const userId = "30000000-0000-4000-8000-000000000003";
const connectionId = "50000000-0000-4000-8000-000000000005";

describe("gmail service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "unit-test-public-key";
    process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
    process.env.GOOGLE_CLIENT_ID = "google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret";
    process.env.GOOGLE_REDIRECT_URI =
      "http://localhost:3000/api/gmail/callback";
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    mocks.getOrganizationContext.mockResolvedValue({
      userId,
      organizationId,
      role: "member",
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests send and readonly scopes without broader Gmail access", () => {
    const url = new URL(
      buildGmailAuthorizationUrl({
        state: "state",
        codeChallenge: "challenge",
      }),
    );
    const scopes = url.searchParams.get("scope") ?? "";
    expect(scopes).toContain("https://www.googleapis.com/auth/gmail.send");
    expect(scopes).toContain("https://www.googleapis.com/auth/gmail.readonly");
    expect(scopes).not.toContain("https://mail.google.com/");
    expect(url.searchParams.get("include_granted_scopes")).toBe("true");
  });

  it("retries transient Gmail API failures and stops on authorization errors", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({}),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ historyId: "42" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    await expect(gmailApiGet("access", "/profile")).resolves.toEqual({
      ok: true,
      data: { historyId: "42" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({}),
    });
    await expect(gmailApiGet("access", "/profile")).resolves.toMatchObject({
      ok: false,
      status: 401,
      retryable: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats a revoked refresh token as a reconnect requirement", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: "invalid_grant" }),
      }),
    );

    await expect(
      refreshGmailAccessToken("refresh-token"),
    ).rejects.toMatchObject({
      code: "GMAIL_PERMISSION_REVOKED",
    });
  });

  it("does not send when the member has no Gmail connection in the active organization", async () => {
    const filters: Record<string, string> = {};
    mocks.createSupabaseServerClient.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: (column: string, value: string) => {
            filters[column] = value;
            return {
              eq: (nextColumn: string, nextValue: string) => {
                filters[nextColumn] = nextValue;
                return {
                  eq: () => ({
                    maybeSingle: async () => ({ data: null, error: null }),
                  }),
                };
              },
            };
          },
        }),
      }),
    });

    await expect(getAuthorizedMemberGmailTokens()).rejects.toBeInstanceOf(
      AppError,
    );
    expect(filters.organization_id).toBe(organizationId);
    expect(filters.user_id).toBe(userId);
    expect(filters.organization_id).not.toBe(otherOrganizationId);
  });

  it("records a successful Gmail send from a mocked API response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: "gmail-message-1" }),
      }),
    );

    await expect(
      sendGmailRawMessage({ accessToken: "access", raw: "raw" }),
    ).resolves.toEqual({
      outcome: "sent",
      messageId: "gmail-message-1",
      threadId: null,
    });
  });

  it("treats a network failure as an unknown send", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
    await expect(
      sendGmailRawMessage({ accessToken: "access", raw: "raw" }),
    ).resolves.toMatchObject({ outcome: "unknown" });
  });

  it("refreshes an expired access token for the authorized member connection", async () => {
    const access = encryptGmailToken("expired-access");
    const refresh = encryptGmailToken("refresh-token");
    mocks.createSupabaseServerClient.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: connectionId,
                    organization_id: organizationId,
                    user_id: userId,
                    scope: "member",
                    provider: "gmail",
                    email_address: "member@example.test",
                    provider_account_id: "google-sub",
                    token_expires_at: new Date(Date.now() - 1000).toISOString(),
                    status: "connected",
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                  },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      }),
    });
    mocks.createSupabaseServiceClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: connectionId,
                    email_address: "member@example.test",
                    encrypted_access_token: access,
                    encrypted_refresh_token: refresh,
                    token_expires_at: new Date(Date.now() - 1000).toISOString(),
                    status: "connected",
                  },
                  error: null,
                }),
              }),
            }),
          }),
        }),
        update: () => ({
          eq: () => ({
            eq: () => ({
              eq: async () => ({ error: null }),
            }),
          }),
        }),
      }),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          access_token: "new-access",
          expires_in: 3600,
        }),
      }),
    );

    await expect(getAuthorizedMemberGmailTokens()).resolves.toEqual({
      connectionId,
      emailAddress: "member@example.test",
      accessToken: "new-access",
    });
  });
});
