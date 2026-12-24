import { describe, expect, it } from "vitest";
import {
  GMAIL_OAUTH_SCOPES,
  GMAIL_READONLY_SCOPE,
  hasGmailReadonlyScope,
  parseGrantedScopes,
} from "./scopes";

describe("gmail oauth scopes", () => {
  it("keeps send access and adds readonly without broader mailbox scopes", () => {
    expect(GMAIL_OAUTH_SCOPES).toContain(
      "https://www.googleapis.com/auth/gmail.send",
    );
    expect(GMAIL_OAUTH_SCOPES).toContain(GMAIL_READONLY_SCOPE);
    expect(GMAIL_OAUTH_SCOPES).not.toContain("https://mail.google.com/");
  });

  it("detects a connection that still lacks readonly access", () => {
    expect(
      hasGmailReadonlyScope(
        parseGrantedScopes(
          "openid email https://www.googleapis.com/auth/gmail.send",
        ),
      ),
    ).toBe(false);
    expect(hasGmailReadonlyScope([GMAIL_READONLY_SCOPE])).toBe(true);
  });
});
