import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors";
import { decryptGmailToken, encryptGmailToken } from "./gmail-token-encryption";

const currentKey = randomBytes(32).toString("base64");
const previousKey = randomBytes(32).toString("base64");

describe("gmail token encryption", () => {
  beforeEach(() => {
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY = currentKey;
    delete process.env.GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS;
  });

  afterEach(() => {
    delete process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
    delete process.env.GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS;
  });

  it("encrypts and decrypts a token without storing plaintext", () => {
    const encrypted = encryptGmailToken("refresh-token-value");
    expect(encrypted).not.toContain("refresh-token-value");
    expect(encrypted.startsWith("v1.k1.")).toBe(true);
    expect(decryptGmailToken(encrypted)).toBe("refresh-token-value");
  });

  it("rejects a tampered ciphertext", () => {
    const encrypted = encryptGmailToken("refresh-token-value");
    const tampered = `${encrypted.slice(0, -2)}aa`;
    expect(() => decryptGmailToken(tampered)).toThrow(AppError);
  });

  it("decrypts with the previous key during rotation", () => {
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY = previousKey;
    const encrypted = encryptGmailToken("legacy-refresh-token");
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY = currentKey;
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS = previousKey;
    expect(decryptGmailToken(encrypted)).toBe("legacy-refresh-token");
  });

  it("rejects an invalid encryption key", () => {
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY = "too-short";
    expect(() => encryptGmailToken("refresh-token-value")).toThrow(
      "GMAIL_TOKEN_ENCRYPTION_KEY",
    );
  });
});
