export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const GMAIL_READONLY_SCOPE =
  "https://www.googleapis.com/auth/gmail.readonly";

export const GMAIL_OAUTH_SCOPES = [
  "openid",
  "email",
  GMAIL_SEND_SCOPE,
  GMAIL_READONLY_SCOPE,
] as const;

export function parseGrantedScopes(scope: string | null | undefined): string[] {
  if (!scope) {
    return [];
  }
  return [
    ...new Set(
      scope
        .split(/\s+/)
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

export function hasGmailReadonlyScope(
  scopes: string[] | null | undefined,
): boolean {
  return Boolean(scopes?.includes(GMAIL_READONLY_SCOPE));
}

export function hasGmailSendScope(
  scopes: string[] | null | undefined,
): boolean {
  return Boolean(scopes?.includes(GMAIL_SEND_SCOPE));
}
