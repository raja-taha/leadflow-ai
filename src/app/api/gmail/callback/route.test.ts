import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  completeGmailOAuthConnection: vi.fn(),
  getOrganizationContext: vi.fn(),
}));

vi.mock("@/lib/security/organization-context", () => ({
  getOrganizationContext: mocks.getOrganizationContext,
}));
vi.mock("@/services/gmail.service", () => ({
  completeGmailOAuthConnection: mocks.completeGmailOAuthConnection,
}));
vi.mock("server-only", () => ({}));

import { NextRequest } from "next/server";
import {
  createGmailOAuthState,
  GMAIL_OAUTH_STATE_COOKIE,
  GMAIL_OAUTH_VERIFIER_COOKIE,
} from "@/lib/gmail/oauth-state";
import { GET } from "./route";

const userId = "30000000-0000-4000-8000-000000000003";
const organizationId = "10000000-0000-4000-8000-000000000001";

describe("GET /api/gmail/callback", () => {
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

  it("rejects a callback with an OAuth error", async () => {
    const response = await GET(
      new NextRequest(
        "http://localhost:3000/api/gmail/callback?error=access_denied",
      ),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("gmail=gmail-denied");
    expect(mocks.completeGmailOAuthConnection).not.toHaveBeenCalled();
  });

  it("rejects a callback with an invalid state", async () => {
    const created = createGmailOAuthState({ userId, organizationId });
    const request = new NextRequest(
      "http://localhost:3000/api/gmail/callback?code=abc&state=forged",
    );
    request.cookies.set(GMAIL_OAUTH_STATE_COOKIE, created.cookieValue);
    request.cookies.set(GMAIL_OAUTH_VERIFIER_COOKIE, "verifier");

    const response = await GET(request);
    expect(response.headers.get("location")).toContain("gmail=callback-error");
    expect(mocks.completeGmailOAuthConnection).not.toHaveBeenCalled();
  });

  it("rejects an unvalidated next redirect", async () => {
    const response = await GET(
      new NextRequest(
        "http://localhost:3000/api/gmail/callback?code=abc&state=ok&next=https://evil.example",
      ),
    );
    expect(response.headers.get("location")).toContain(
      "http://localhost:3000/dashboard/settings",
    );
    expect(response.headers.get("location")).not.toContain("evil.example");
    expect(mocks.completeGmailOAuthConnection).not.toHaveBeenCalled();
  });

  it("completes a valid callback", async () => {
    const created = createGmailOAuthState({ userId, organizationId });
    const request = new NextRequest(
      `http://localhost:3000/api/gmail/callback?code=abc&state=${created.state}`,
    );
    request.cookies.set(GMAIL_OAUTH_STATE_COOKIE, created.cookieValue);
    request.cookies.set(GMAIL_OAUTH_VERIFIER_COOKIE, "verifier");
    mocks.completeGmailOAuthConnection.mockResolvedValue(undefined);

    const response = await GET(request);
    expect(mocks.completeGmailOAuthConnection).toHaveBeenCalledWith({
      code: "abc",
      codeVerifier: "verifier",
    });
    expect(response.headers.get("location")).toContain("gmail=connected");
  });
});
