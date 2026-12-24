export type OutboundMatchRecord = {
  id: string;
  leadId: string;
  gmailThreadId: string | null;
  rfcMessageId: string | null;
  providerMessageId: string | null;
};

export type LeadEmailRecord = {
  id: string;
  email: string;
};

export type ReplyMatchResult =
  | {
      status: "matched";
      leadId: string;
      sendAttemptId: string | null;
      method: "thread" | "headers" | "sender";
    }
  | { status: "unmatched"; reason: "ambiguous" | "none" }
  | { status: "skipped"; reason: "not_a_reply" };

function normalizeMessageId(value: string): string {
  return value.trim().replace(/^<|>$/g, "").toLowerCase();
}

function referencedIds(
  inReplyTo: string | null,
  references: string | null,
): string[] {
  const values = `${inReplyTo ?? ""} ${references ?? ""}`
    .split(/\s+/)
    .map(normalizeMessageId)
    .filter(Boolean);
  return [...new Set(values)];
}

export function matchInboundReply(input: {
  senderEmail: string;
  threadId: string | null;
  inReplyTo: string | null;
  references: string | null;
  outbound: OutboundMatchRecord[];
  leads: LeadEmailRecord[];
}): ReplyMatchResult {
  if (input.threadId) {
    const threadMatches = input.outbound.filter(
      (item) => item.gmailThreadId && item.gmailThreadId === input.threadId,
    );
    const leadIds = [...new Set(threadMatches.map((item) => item.leadId))];
    if (leadIds.length === 1) {
      return {
        status: "matched",
        leadId: leadIds[0]!,
        sendAttemptId: threadMatches[0]?.id ?? null,
        method: "thread",
      };
    }
    if (leadIds.length > 1) {
      return { status: "unmatched", reason: "ambiguous" };
    }
  }

  const refs = referencedIds(input.inReplyTo, input.references);
  if (refs.length > 0) {
    const headerMatches = input.outbound.filter((item) => {
      const candidates = [item.rfcMessageId, item.providerMessageId]
        .filter((value): value is string => Boolean(value))
        .map(normalizeMessageId);
      return candidates.some((candidate) => refs.includes(candidate));
    });
    const leadIds = [...new Set(headerMatches.map((item) => item.leadId))];
    if (leadIds.length === 1) {
      return {
        status: "matched",
        leadId: leadIds[0]!,
        sendAttemptId: headerMatches[0]?.id ?? null,
        method: "headers",
      };
    }
    if (leadIds.length > 1) {
      return { status: "unmatched", reason: "ambiguous" };
    }
  }

  const senderLeads = input.leads.filter(
    (lead) => lead.email.trim().toLowerCase() === input.senderEmail,
  );
  const hasAdditionalEvidence = Boolean(
    input.threadId || input.inReplyTo || input.references,
  );
  if (senderLeads.length > 1) {
    return { status: "unmatched", reason: "ambiguous" };
  }
  if (senderLeads.length === 1 && hasAdditionalEvidence) {
    return {
      status: "matched",
      leadId: senderLeads[0]!.id,
      sendAttemptId: null,
      method: "sender",
    };
  }

  return { status: "unmatched", reason: "none" };
}
