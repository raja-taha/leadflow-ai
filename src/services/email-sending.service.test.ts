import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  createSupabaseServiceClient: vi.fn(),
  getAuthorizedMemberGmailTokens: vi.fn(),
  getOrganizationContext: vi.fn(),
  sendGmailRawMessage: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("@/lib/supabase/service", () => ({
  createSupabaseServiceClient: mocks.createSupabaseServiceClient,
}));
vi.mock("@/lib/security/organization-context", () => ({
  getOrganizationContext: mocks.getOrganizationContext,
}));
vi.mock("@/services/gmail.service", () => ({
  fetchGmailRfcMessageId: vi.fn().mockResolvedValue("<rfc@example.test>"),
  getAuthorizedMemberGmailTokens: mocks.getAuthorizedMemberGmailTokens,
  sendGmailRawMessage: mocks.sendGmailRawMessage,
}));

import {
  reconcileUnknownEmailSend,
  sendApprovedEmailDraft,
} from "./email-sending.service";

const organizationId = "10000000-0000-4000-8000-000000000001";
const otherOrganizationId = "10000000-0000-4000-8000-000000000099";
const leadId = "20000000-0000-4000-8000-000000000002";
const userId = "30000000-0000-4000-8000-000000000003";
const draftId = "40000000-0000-4000-8000-000000000004";
const connectionId = "50000000-0000-4000-8000-000000000005";
const attemptId = "60000000-0000-4000-8000-000000000006";

type Draft = {
  id: string;
  organization_id: string;
  lead_id: string;
  subject: string;
  body: string;
  status: string;
};

let draft: Draft;
let leadEmail: string;
let latestAttempt: Record<string, unknown> | null;
let insertError: { code: string } | null;
let rpcResult: boolean;
let rpcError: { code: string } | null;
let insertedAttempt: Record<string, unknown> | null;
let updatedAttempt: Record<string, unknown> | null;
let draftOrgFilter: string | null;

function createQuery(table: string, client: "user" | "service") {
  const filters: Record<string, string> = {};
  const query = {
    select: () => query,
    insert: (row: Record<string, unknown>) => {
      insertedAttempt = {
        id: attemptId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        provider_message_id: null,
        error_code: null,
        error_message: null,
        ...row,
      };
      return {
        select: () => ({
          single: async () =>
            insertError
              ? { data: null, error: insertError }
              : { data: insertedAttempt, error: null },
        }),
      };
    },
    update: (row: Record<string, unknown>) => {
      updatedAttempt = { ...(latestAttempt ?? insertedAttempt), ...row };
      return {
        eq: () => ({
          eq: async () => ({ error: null }),
        }),
      };
    },
    eq: (column: string, value: string) => {
      filters[column] = value;
      if (table === "email_drafts" && column === "organization_id") {
        draftOrgFilter = value;
      }
      return query;
    },
    order: () => query,
    limit: () => query,
    maybeSingle: async () => {
      if (table === "email_drafts") {
        if (
          filters.organization_id !== organizationId ||
          filters.id !== draft.id
        ) {
          return { data: null, error: null };
        }
        return { data: draft, error: null };
      }
      if (table === "leads") {
        if (
          filters.organization_id !== organizationId ||
          filters.id !== leadId
        ) {
          return { data: null, error: null };
        }
        return { data: { id: leadId, email: leadEmail }, error: null };
      }
      if (table === "email_send_attempts") {
        if (filters.id && latestAttempt && latestAttempt.id !== filters.id) {
          return { data: null, error: null };
        }
        if (
          filters.organization_id &&
          filters.organization_id !== organizationId
        ) {
          return { data: null, error: null };
        }
        return {
          data: updatedAttempt ?? latestAttempt,
          error: null,
        };
      }
      return { data: null, error: null };
    },
  };
  void client;
  return query;
}

describe("email sending service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    draft = {
      id: draftId,
      organization_id: organizationId,
      lead_id: leadId,
      subject: "Re: Website redesign",
      body: "Hi Taylor, thanks for reaching out.",
      status: "approved",
    };
    leadEmail = "lead@example.test";
    latestAttempt = null;
    insertError = null;
    rpcResult = true;
    rpcError = null;
    insertedAttempt = null;
    updatedAttempt = null;
    draftOrgFilter = null;
    mocks.getOrganizationContext.mockResolvedValue({
      userId,
      organizationId,
      role: "member",
    });
    mocks.getAuthorizedMemberGmailTokens.mockResolvedValue({
      connectionId,
      emailAddress: "member@example.test",
      accessToken: "access-token",
    });
    mocks.sendGmailRawMessage.mockResolvedValue({
      outcome: "sent",
      messageId: "gmail-message-1",
    });
    mocks.createSupabaseServerClient.mockResolvedValue({
      from: (table: string) => createQuery(table, "user"),
    });
    mocks.createSupabaseServiceClient.mockReturnValue({
      from: (table: string) => createQuery(table, "service"),
      rpc: async () => ({ data: rpcResult, error: rpcError }),
    });
  });

  it("requires explicit confirmation before sending", async () => {
    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: false }),
    ).rejects.toMatchObject({ code: "EMAIL_SEND_CONFIRMATION_REQUIRED" });
    expect(mocks.sendGmailRawMessage).not.toHaveBeenCalled();
  });

  it("rejects a draft that is not approved", async () => {
    draft.status = "draft";
    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: true }),
    ).rejects.toMatchObject({ code: "EMAIL_DRAFT_NOT_APPROVED" });
    expect(mocks.sendGmailRawMessage).not.toHaveBeenCalled();
  });

  it("does not load a draft from another organization", async () => {
    mocks.getOrganizationContext.mockResolvedValue({
      userId,
      organizationId: otherOrganizationId,
      role: "member",
    });
    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: true }),
    ).rejects.toMatchObject({ code: "EMAIL_DRAFT_NOT_FOUND" });
    expect(draftOrgFilter).toBe(otherOrganizationId);
    expect(mocks.sendGmailRawMessage).not.toHaveBeenCalled();
  });

  it("rejects an invalid lead recipient instead of accepting a frontend address", async () => {
    leadEmail = "not-an-email";
    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: true }),
    ).rejects.toMatchObject({ code: "EMAIL_ADDRESS_INVALID" });
    expect(mocks.sendGmailRawMessage).not.toHaveBeenCalled();
  });

  it("prevents a duplicate send of an already sent draft", async () => {
    draft.status = "sent";
    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: true }),
    ).rejects.toMatchObject({ code: "EMAIL_DRAFT_ALREADY_SENT" });
    expect(mocks.sendGmailRawMessage).not.toHaveBeenCalled();
  });

  it("prevents concurrent send attempts", async () => {
    insertError = { code: "23505" };
    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: true }),
    ).rejects.toMatchObject({ code: "EMAIL_SEND_IN_PROGRESS" });
  });

  it("records a successful send after Gmail accepts the message", async () => {
    latestAttempt = null;
    mocks.createSupabaseServiceClient.mockReturnValue({
      from: (table: string) => createQuery(table, "service"),
      rpc: async () => {
        latestAttempt = {
          ...(insertedAttempt ?? {}),
          status: "sent",
          provider_message_id: "gmail-message-1",
        };
        return { data: true, error: null };
      },
    });

    const attempt = await sendApprovedEmailDraft({
      draftId,
      confirmed: true,
    });
    expect(mocks.sendGmailRawMessage).toHaveBeenCalledOnce();
    expect(insertedAttempt?.recipient).toBe("lead@example.test");
    expect(insertedAttempt?.sender_email).toBe("member@example.test");
    expect(attempt.status).toBe("sent");
    expect(attempt.provider_message_id).toBe("gmail-message-1");
  });

  it("records a failed Gmail API response without marking the draft sent", async () => {
    mocks.sendGmailRawMessage.mockResolvedValue({
      outcome: "failed",
      errorCode: "GMAIL_SEND_REJECTED",
      errorMessage:
        "Gmail rejected this email. Review the draft and try again.",
    });

    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: true }),
    ).rejects.toMatchObject({ code: "GMAIL_SEND_REJECTED" });
    expect(updatedAttempt?.status).toBe("failed");
  });

  it("does not retry an ambiguous Gmail result", async () => {
    mocks.sendGmailRawMessage.mockResolvedValue({
      outcome: "unknown",
      errorCode: "GMAIL_SEND_AMBIGUOUS",
      errorMessage:
        "The send result is unknown. Confirm whether the email was delivered before trying again.",
    });

    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: true }),
    ).rejects.toMatchObject({ code: "EMAIL_SEND_UNKNOWN" });
    expect(updatedAttempt?.status).toBe("unknown");
    expect(mocks.sendGmailRawMessage).toHaveBeenCalledOnce();
  });

  it("flags reconciliation when Gmail accepts a message but recording fails", async () => {
    rpcResult = false;
    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: true }),
    ).rejects.toMatchObject({ code: "EMAIL_SEND_UNKNOWN" });
    expect(updatedAttempt?.status).toBe("unknown");
    expect(updatedAttempt?.provider_message_id).toBe("gmail-message-1");
    expect(mocks.sendGmailRawMessage).toHaveBeenCalledOnce();
  });

  it("requires reconciliation before sending an unknown attempt again", async () => {
    latestAttempt = {
      id: attemptId,
      organization_id: organizationId,
      email_draft_id: draftId,
      status: "unknown",
      updated_at: new Date().toISOString(),
    };
    await expect(
      sendApprovedEmailDraft({ draftId, confirmed: true }),
    ).rejects.toMatchObject({ code: "EMAIL_SEND_RECONCILIATION_REQUIRED" });
    expect(mocks.sendGmailRawMessage).not.toHaveBeenCalled();
  });

  it("does not treat a confirmed-not-sent reconciliation as a send", async () => {
    latestAttempt = {
      id: attemptId,
      organization_id: organizationId,
      email_draft_id: draftId,
      status: "unknown",
      provider_message_id: null,
      updated_at: new Date().toISOString(),
    };
    const result = await reconcileUnknownEmailSend({
      attemptId,
      decision: "confirmed_not_sent",
      confirmed: true,
    });
    expect(result.status).toBe("failed");
    expect(mocks.sendGmailRawMessage).not.toHaveBeenCalled();
  });
});
