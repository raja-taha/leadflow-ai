import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getSupabaseEnv, isGmailConfigured } from "@/lib/env";
import {
  assertGmailOAuthStateMatch,
  GMAIL_OAUTH_STATE_COOKIE,
  GMAIL_OAUTH_VERIFIER_COOKIE,
  gmailOAuthCookieOptions,
  readGmailOAuthStateCookie,
  sanitizeGmailCallbackError,
} from "@/lib/gmail/oauth-state";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { completeGmailOAuthConnection } from "@/services/gmail.service";

function clearOAuthCookies(response: NextResponse) {
  response.cookies.set(GMAIL_OAUTH_STATE_COOKIE, "", {
    ...gmailOAuthCookieOptions(0),
    maxAge: 0,
  });
  response.cookies.set(GMAIL_OAUTH_VERIFIER_COOKIE, "", {
    ...gmailOAuthCookieOptions(0),
    maxAge: 0,
  });
}

function settingsRedirect(query: string) {
  const appUrl = new URL(getSupabaseEnv().NEXT_PUBLIC_SITE_URL);
  const response = NextResponse.redirect(
    new URL(`/dashboard/settings?${query}`, appUrl),
  );
  clearOAuthCookies(response);
  return response;
}

export async function GET(request: NextRequest) {
  if (!isGmailConfigured()) {
    return settingsRedirect("gmail=unconfigured");
  }

  const requestUrl = new URL(request.url);
  const oauthError = requestUrl.searchParams.get("error");
  if (oauthError) {
    return settingsRedirect(`gmail=${sanitizeGmailCallbackError(oauthError)}`);
  }

  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const next = requestUrl.searchParams.get("next");
  if (next) {
    return settingsRedirect("gmail=callback-error");
  }
  if (!code) {
    return settingsRedirect("gmail=callback-error");
  }

  try {
    const context = await getOrganizationContext();
    const expected = readGmailOAuthStateCookie(
      request.cookies.get(GMAIL_OAUTH_STATE_COOKIE)?.value,
    );
    assertGmailOAuthStateMatch({
      expected,
      receivedState: state,
      userId: context.userId,
      organizationId: context.organizationId,
    });
    const verifier = request.cookies.get(GMAIL_OAUTH_VERIFIER_COOKIE)?.value;
    if (!verifier) {
      throw new AppError(
        "The Gmail connection request expired. Start again from Settings.",
        "GMAIL_OAUTH_VERIFIER_MISSING",
        400,
      );
    }
    await completeGmailOAuthConnection({ code, codeVerifier: verifier });
    return settingsRedirect("gmail=connected");
  } catch (error) {
    if (error instanceof AppError) {
      logger.warn(`gmail.callback_failed:${error.code}`);
      if (error.statusCode === 401) {
        const appUrl = new URL(getSupabaseEnv().NEXT_PUBLIC_SITE_URL);
        const response = NextResponse.redirect(new URL("/login", appUrl));
        clearOAuthCookies(response);
        return response;
      }
    } else {
      logger.error("gmail.callback_failed:unexpected");
    }
    return settingsRedirect("gmail=callback-error");
  }
}
