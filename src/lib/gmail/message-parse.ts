const MAX_BODY_LENGTH = 20_000;
const MAX_SUBJECT_LENGTH = 998;

export type ParsedInboundMessage = {
  gmailMessageId: string;
  gmailThreadId: string | null;
  senderEmail: string;
  recipientEmail: string | null;
  subject: string;
  messageTimestamp: string;
  bodyText: string;
  inReplyTo: string | null;
  referenceIds: string | null;
  rfcMessageId: string | null;
  autoSubmitted: boolean;
};

type GmailHeader = { name?: string; value?: string };
type GmailPart = {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
  headers?: GmailHeader[];
};

export type GmailMessagePayload = {
  id?: string;
  threadId?: string;
  internalDate?: string;
  payload?: GmailPart;
};

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function headerValue(
  headers: GmailHeader[] | undefined,
  name: string,
): string | null {
  const match = headers?.find(
    (header) => header.name?.toLowerCase() === name.toLowerCase(),
  );
  const value = match?.value?.trim();
  return value ? value : null;
}

export function extractEmailAddress(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const angle = value.match(/<([^>]+)>/);
  const candidate = (angle?.[1] ?? value).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate) || candidate.length > 320) {
    return null;
  }
  return candidate;
}

function stripHtml(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function collectBodies(
  part: GmailPart | undefined,
  into: { plain: string[]; html: string[] },
) {
  if (!part) {
    return;
  }
  if (part.filename) {
    return;
  }
  const mime = part.mimeType?.toLowerCase() ?? "";
  if (part.body?.data && mime === "text/plain") {
    into.plain.push(decodeBase64Url(part.body.data));
  } else if (part.body?.data && mime === "text/html") {
    into.html.push(decodeBase64Url(part.body.data));
  }
  for (const child of part.parts ?? []) {
    collectBodies(child, into);
  }
}

export function parseGmailMessage(
  message: GmailMessagePayload,
): ParsedInboundMessage | null {
  const gmailMessageId = message.id?.trim() ?? "";
  if (!gmailMessageId) {
    return null;
  }

  const headers = message.payload?.headers;
  const senderEmail = extractEmailAddress(headerValue(headers, "From"));
  if (!senderEmail) {
    return null;
  }

  const bodies = { plain: [] as string[], html: [] as string[] };
  collectBodies(message.payload, bodies);
  const rawBody =
    bodies.plain.join("\n").trim() || stripHtml(bodies.html.join("\n"));
  const bodyText = rawBody.slice(0, MAX_BODY_LENGTH);
  const subject = (headerValue(headers, "Subject") ?? "").slice(
    0,
    MAX_SUBJECT_LENGTH,
  );
  const timestampMs = Number(message.internalDate);
  const messageTimestamp = Number.isFinite(timestampMs)
    ? new Date(timestampMs).toISOString()
    : new Date().toISOString();
  const autoSubmittedHeader = headerValue(headers, "Auto-Submitted");

  return {
    gmailMessageId,
    gmailThreadId: message.threadId?.trim() || null,
    senderEmail,
    recipientEmail: extractEmailAddress(headerValue(headers, "To")),
    subject,
    messageTimestamp,
    bodyText,
    inReplyTo: headerValue(headers, "In-Reply-To"),
    referenceIds: headerValue(headers, "References"),
    rfcMessageId:
      headerValue(headers, "Message-ID") ?? headerValue(headers, "Message-Id"),
    autoSubmitted: Boolean(
      autoSubmittedHeader && autoSubmittedHeader.toLowerCase() !== "no",
    ),
  };
}

export function isIgnorableInboundSender(email: string): boolean {
  const local = email.split("@")[0] ?? "";
  return (
    local === "mailer-daemon" ||
    local === "postmaster" ||
    (email.endsWith("@googlemail.com") && local.includes("noreply"))
  );
}

export function previewBody(body: string, max = 280): string {
  const compact = body.replace(/\s+/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max)}…` : compact;
}
