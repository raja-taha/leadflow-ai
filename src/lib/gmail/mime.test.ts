import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { buildGmailMimeMessage, encodeGmailRawMessage } from "./mime";

describe("gmail mime generation", () => {
  it("builds a plain-text MIME message for the lead recipient", () => {
    const mime = buildGmailMimeMessage({
      from: "Agency.Member@example.test",
      to: "Lead.Person@example.test",
      subject: "Re: Website redesign",
      body: "Hi Taylor,\nThanks for reaching out.",
    });

    expect(mime).toContain("From: agency.member@example.test");
    expect(mime).toContain("To: lead.person@example.test");
    expect(mime).toContain("Subject: Re: Website redesign");
    expect(mime).toContain("Hi Taylor,\r\nThanks for reaching out.");
    expect(encodeGmailRawMessage(mime)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("rejects header injection in the recipient or subject", () => {
    expect(() =>
      buildGmailMimeMessage({
        from: "member@example.test",
        to: "lead@example.test\r\nBcc: attacker@example.test",
        subject: "Hello",
        body: "Body",
      }),
    ).toThrow(AppError);

    expect(() =>
      buildGmailMimeMessage({
        from: "member@example.test",
        to: "lead@example.test",
        subject: "Hello\nBcc: attacker@example.test",
        body: "Body",
      }),
    ).toThrow(AppError);
  });
});
