import { describe, expect, it } from "vitest";
import { parseGmailMessage } from "./message-parse";

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

describe("gmail message parsing", () => {
  it("extracts plain text and reply headers", () => {
    const parsed = parseGmailMessage({
      id: "msg-1",
      threadId: "thread-1",
      internalDate: "1730000000000",
      payload: {
        headers: [
          { name: "From", value: "Lead Person <lead@example.test>" },
          { name: "To", value: "member@example.test" },
          { name: "Subject", value: "Re: Hello" },
          { name: "In-Reply-To", value: "<outbound@example.test>" },
          { name: "Message-ID", value: "<reply@example.test>" },
        ],
        mimeType: "text/plain",
        body: { data: encode("Thanks, I am interested.") },
      },
    });

    expect(parsed?.senderEmail).toBe("lead@example.test");
    expect(parsed?.bodyText).toContain("Thanks, I am interested.");
    expect(parsed?.inReplyTo).toBe("<outbound@example.test>");
  });

  it("strips HTML instead of keeping markup", () => {
    const parsed = parseGmailMessage({
      id: "msg-2",
      threadId: "thread-2",
      internalDate: "1730000000000",
      payload: {
        headers: [{ name: "From", value: "lead@example.test" }],
        mimeType: "text/html",
        body: { data: encode("<p>Hello <b>there</b></p>") },
      },
    });
    expect(parsed?.bodyText).toBe("Hello there");
    expect(parsed?.bodyText).not.toContain("<");
  });

  it("truncates oversized bodies and rejects malformed senders", () => {
    const parsed = parseGmailMessage({
      id: "msg-3",
      payload: {
        headers: [{ name: "From", value: "lead@example.test" }],
        mimeType: "text/plain",
        body: { data: encode("a".repeat(25_000)) },
      },
    });
    expect(parsed?.bodyText).toHaveLength(20_000);

    expect(
      parseGmailMessage({
        id: "msg-4",
        payload: { headers: [{ name: "From", value: "not-an-email" }] },
      }),
    ).toBeNull();
  });
});
