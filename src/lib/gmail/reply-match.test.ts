import { describe, expect, it } from "vitest";
import { matchInboundReply } from "./reply-match";

const outbound = [
  {
    id: "attempt-1",
    leadId: "lead-1",
    gmailThreadId: "thread-1",
    rfcMessageId: "<outbound@example.test>",
    providerMessageId: "gmail-1",
  },
];

describe("inbound reply matching", () => {
  it("matches by Gmail thread ID", () => {
    expect(
      matchInboundReply({
        senderEmail: "lead@example.test",
        threadId: "thread-1",
        inReplyTo: null,
        references: null,
        outbound,
        leads: [{ id: "lead-1", email: "lead@example.test" }],
      }),
    ).toMatchObject({ status: "matched", method: "thread", leadId: "lead-1" });
  });

  it("matches by In-Reply-To or References headers", () => {
    expect(
      matchInboundReply({
        senderEmail: "other@example.test",
        threadId: "thread-other",
        inReplyTo: "<outbound@example.test>",
        references: null,
        outbound,
        leads: [{ id: "lead-1", email: "lead@example.test" }],
      }),
    ).toMatchObject({ status: "matched", method: "headers", leadId: "lead-1" });
  });

  it("does not guess when multiple leads share an email", () => {
    expect(
      matchInboundReply({
        senderEmail: "shared@example.test",
        threadId: null,
        inReplyTo: "<unknown@example.test>",
        references: null,
        outbound,
        leads: [
          { id: "lead-1", email: "shared@example.test" },
          { id: "lead-2", email: "shared@example.test" },
        ],
      }),
    ).toEqual({ status: "unmatched", reason: "ambiguous" });
  });

  it("leaves messages unmatched without reliable evidence", () => {
    expect(
      matchInboundReply({
        senderEmail: "lead@example.test",
        threadId: null,
        inReplyTo: null,
        references: null,
        outbound,
        leads: [{ id: "lead-1", email: "lead@example.test" }],
      }),
    ).toEqual({ status: "unmatched", reason: "none" });
  });

  it("matches a unique sender only when additional evidence exists", () => {
    expect(
      matchInboundReply({
        senderEmail: "lead@example.test",
        threadId: "unknown-thread",
        inReplyTo: null,
        references: null,
        outbound,
        leads: [{ id: "lead-1", email: "lead@example.test" }],
      }),
    ).toMatchObject({ status: "matched", method: "sender", leadId: "lead-1" });
  });
});
