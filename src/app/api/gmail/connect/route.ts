import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getSupabaseEnv, isGmailConfigured } from "@/lib/env";
import {
  createGmailOAuthState,
  createPkcePair,
  GMAIL_OAUTH_STATE_COOKIE,
  GMAIL_OAUTH_VERIFIER_COOKIE,
  gmailOAuthCookieOptions,
} from "@/lib/gmail/oauth-state";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { buildGmailAuthorizationUrl } from "@/services/gmail.service";

function settingsRedirect(query: string) {
  const appUrl = new URL(getSupabaseEnv().NEXT_PUBLIC_SITE_URL);
  return NextResponse.redirect(new URL(`/dashboard/settings?${query}`, appUrl));
}

export async function GET() {
  try {
    const context = await getOrganizationContext();
    if (!isGmailConfigured()) {
      return settingsRedirect("gmail=unconfigured");
    }
    const { state, cookieValue } = createGmailOAuthState({
      userId: context.userId,
      organizationId: context.organizationId,
    });
    const pkce = createPkcePair();
    const authorizationUrl = buildGmailAuthorizationUrl({
      state,
      codeChallenge: pkce.challenge,
    });
    const response = NextResponse.redirect(authorizationUrl);
    response.cookies.set(
      GMAIL_OAUTH_STATE_COOKIE,
      cookieValue,
      gmailOAuthCookieOptions(),
    );
    response.cookies.set(
      GMAIL_OAUTH_VERIFIER_COOKIE,
      pkce.verifier,
      gmailOAuthCookieOptions(),
    );
    return response;
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 401) {
      const appUrl = new URL(getSupabaseEnv().NEXT_PUBLIC_SITE_URL);
      return NextResponse.redirect(new URL("/login", appUrl));
    }
    logger.error("gmail.connect_failed");
    return settingsRedirect("gmail=connect-error");
  }
}
