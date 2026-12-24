import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { AppError } from "@/lib/errors";
import { getGmailTokenEncryptionKeys } from "@/lib/env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const CURRENT_VERSION = "v1";
const CURRENT_KEY_ID = "k1";

function decodeKey(raw: string, variableName: string): Buffer {
  const trimmed = raw.trim();
  let decoded: Buffer | null = null;

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    decoded = Buffer.from(trimmed, "hex");
  } else {
    try {
      decoded = Buffer.from(trimmed, "base64");
    } catch {
      decoded = null;
    }
  }

  if (!decoded || decoded.length !== 32) {
    throw new AppError(
      `${variableName} must be a 32-byte key encoded as base64 or hex.`,
      "GMAIL_ENCRYPTION_KEY_INVALID",
      500,
    );
  }

  return decoded;
}

function keyFingerprint(key: Buffer): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 8);
}

export function encryptGmailToken(plaintext: string): string {
  if (!plaintext) {
    throw new AppError(
      "A Gmail token is required for encryption.",
      "GMAIL_TOKEN_MISSING",
      500,
    );
  }

  const keys = getGmailTokenEncryptionKeys();
  const key = decodeKey(keys.current, "GMAIL_TOKEN_ENCRYPTION_KEY");
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    CURRENT_VERSION,
    CURRENT_KEY_ID,
    keyFingerprint(key),
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

function decryptWithKey(payload: string, key: Buffer): string {
  const parts = payload.split(".");
  if (parts.length !== 6 || parts[0] !== CURRENT_VERSION) {
    throw new AppError(
      "The stored Gmail token could not be decrypted.",
      "GMAIL_TOKEN_DECRYPT_FAILED",
      500,
    );
  }

  const iv = Buffer.from(parts[3] ?? "", "base64url");
  const tag = Buffer.from(parts[4] ?? "", "base64url");
  const ciphertext = Buffer.from(parts[5] ?? "", "base64url");

  if (iv.length !== IV_LENGTH || tag.length !== AUTH_TAG_LENGTH) {
    throw new AppError(
      "The stored Gmail token could not be decrypted.",
      "GMAIL_TOKEN_DECRYPT_FAILED",
      500,
    );
  }

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}

export function decryptGmailToken(payload: string): string {
  const keys = getGmailTokenEncryptionKeys();
  const current = decodeKey(keys.current, "GMAIL_TOKEN_ENCRYPTION_KEY");

  try {
    return decryptWithKey(payload, current);
  } catch (error) {
    if (
      error instanceof AppError &&
      error.code === "GMAIL_ENCRYPTION_KEY_INVALID"
    ) {
      throw error;
    }
    if (!keys.previous) {
      throw new AppError(
        "The stored Gmail token could not be decrypted.",
        "GMAIL_TOKEN_DECRYPT_FAILED",
        500,
      );
    }
  }

  const previous = decodeKey(
    keys.previous,
    "GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS",
  );
  try {
    return decryptWithKey(payload, previous);
  } catch {
    throw new AppError(
      "The stored Gmail token could not be decrypted.",
      "GMAIL_TOKEN_DECRYPT_FAILED",
      500,
    );
  }
}

export function assertGmailEncryptionConfigured(): void {
  const keys = getGmailTokenEncryptionKeys();
  decodeKey(keys.current, "GMAIL_TOKEN_ENCRYPTION_KEY");
  if (keys.previous) {
    decodeKey(keys.previous, "GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS");
  }
}
