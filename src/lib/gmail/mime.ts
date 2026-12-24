import { AppError } from "@/lib/errors";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function assertSafeEmailAddress(value: string, field: string): string {
  const email = value.trim().toLowerCase();
  if (
    !EMAIL_PATTERN.test(email) ||
    email.length > 320 ||
    /[\r\n]/.test(value)
  ) {
    throw new AppError(
      `The ${field} email address is invalid.`,
      "EMAIL_ADDRESS_INVALID",
      400,
    );
  }
  return email;
}

function assertSafeHeaderValue(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed || /[\r\n]/.test(value)) {
    throw new AppError(
      `The email ${field} is invalid.`,
      "EMAIL_HEADER_INVALID",
      400,
    );
  }
  return trimmed;
}

function encodeHeader(value: string): string {
  if (/^[\x20-\x7E]+$/.test(value)) {
    return value;
  }
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

export function buildGmailMimeMessage(input: {
  from: string;
  to: string;
  subject: string;
  body: string;
}): string {
  const from = assertSafeEmailAddress(input.from, "sender");
  const to = assertSafeEmailAddress(input.to, "recipient");
  const subject = assertSafeHeaderValue(input.subject, "subject");
  if (!input.body.trim() || input.body.length > 20_000) {
    throw new AppError("The email body is invalid.", "EMAIL_BODY_INVALID", 400);
  }

  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
  ];

  return `${headers.join("\r\n")}\r\n\r\n${input.body.replace(/\r?\n/g, "\r\n")}`;
}

export function encodeGmailRawMessage(mime: string): string {
  return Buffer.from(mime, "utf8").toString("base64url");
}
