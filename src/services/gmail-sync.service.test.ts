import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createNotification: vi.fn(),
  createSupabaseServiceClient: vi.fn(),
  gmailApiGet: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/service", () => ({
  createSupabaseServiceClient: mocks.createSupabaseServiceClient,
}));
vi.mock("@/services/notification.service", () => ({
  createNotification: mocks.createNotification,
}));
vi.mock("@/services/gmail.service", () => ({
  gmailApiGet: mocks.gmailApiGet,
  getAuthorizedMemberGmailTokens: vi.fn(),
  getServiceGmailAccessToken: vi.fn(),
}));

import { AppError } from "@/lib/errors";
import { syncGmailConnection } from "./gmail-sync.service";

const connection = {
  id: "50000000-0000-4000-8000-000000000005",
  organization_id: "10000000-0000-4000-8000-000000000001",
  user_id: "30000000-0000-4000-8000-000000000003",
  email_address: "member@example.test",
  encrypted_access_token: "enc-access",
  encrypted_refresh_token: "enc-refresh",
  token_expires_at: new Date(Date.now() + 3600_000).toISOString(),
  granted_scopes: [
    "openid",
    "email",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/gmail.readonly",
  ],
  history_id: "100",
  status: "connected",
  sync_status: "idle",
  sync_locked_at: null,
};

let lockClaimed: boolean;
let inboundIds: Set<string>;
let insertedInbound: Array<Record<string, unknown>>;
let leadUpdates: Array<Record<string, unknown>>;
let pausedTasks: boolean;
let cursorUpdates: Array<Record<string, unknown>>;

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function createQuery(table: string) {
  const filters: Record<string, string> = {};
  const query = {
    select: () => query,
    insert: (row: Record<string, unknown>) => {
      if (table === "inbound_emails") {
        const key = String(row.gmail_message_id);
        if (inboundIds.has(key)) {
          return Promise.resolve({ error: { code: "23505" } });
        }
        inboundIds.add(key);
        insertedInbound.push(row);
      }
      return Promise.resolve({ error: null });
    },
    update: (row: Record<string, unknown>) => {
      if (table === "gmail_connections") {
        cursorUpdates.push(row);
      }
      if (table === "leads") {
        leadUpdates.push(row);
      }
      if (table === "followup_tasks" && row.status === "paused") {
        pausedTasks = true;
      }
      return query;
    },
    eq: (column: string, value: string) => {
      filters[column] = value;
      return query;
    },
    or: () => query,
    maybeSingle: async () => {
      if (table === "gmail_connections") {
        return {
          data: lockClaimed ? { id: connection.id } : null,
          error: null,
        };
      }
      if (table === "inbound_emails") {
        return {
          data: inboundIds.has(filters.gmail_message_id ?? "")
            ? { id: "existing" }
            : null,
          error: null,
        };
      }
      return { data: null, error: null };
    },
    then: undefined as unknown,
  };

  const promiseQuery = Object.assign(query, {
    then(
      resolve: (value: { data: unknown; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) {
      if (table === "email_send_attempts") {
        return Promise.resolve({
          data: [
            {
              id: "attempt-1",
              lead_id: "lead-1",
              gmail_thread_id: "thread-1",
              rfc_message_id: "<outbound@example.test>",
              provider_message_id: "gmail-out",
              status: "sent",
            },
          ],
          error: null,
        }).then(resolve, reject);
      }
      if (table === "leads" && !leadUpdates.length) {
        return Promise.resolve({
          data: [
            {
              id: "lead-1",
              email: "lead@example.test",
              assigned_to: "30000000-0000-4000-8000-000000000003",
              name: "Taylor",
            },
          ],
          error: null,
        }).then(resolve, reject);
      }
      if (table === "followup_tasks") {
        return Promise.resolve({
          data: [{ id: "task-1", title: "Follow up", assigned_to: null }],
          error: null,
        }).then(resolve, reject);
      }
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    },
  });

  return promiseQuery;
}

describe("gmail sync service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lockClaimed = true;
    inboundIds = new Set();
    insertedInbound = [];
    leadUpdates = [];
    pausedTasks = false;
    cursorUpdates = [];
    process.env.GMAIL_SYNC_BATCH_LIMIT = "25";
    process.env.FOLLOWUP_CRON_SECRET = "1234567890abcdef";
    mocks.createSupabaseServiceClient.mockReturnValue({
      from: (table: string) => createQuery(table),
    });
  });

  it("synchronizes incrementally from history pages and records a matched reply", async () => {
    mocks.gmailApiGet.mockImplementation(
      async (_token: string, path: string) => {
        if (path.startsWith("/history?")) {
          if (path.includes("pageToken=page-2")) {
            return {
              ok: true,
              data: {
                history: [
                  {
                    id: "102",
                    messagesAdded: [{ message: { id: "msg-2" } }],
                  },
                ],
                historyId: "102",
              },
            };
          }
          return {
            ok: true,
            data: {
              history: [
                {
                  id: "101",
                  messagesAdded: [{ message: { id: "msg-1" } }],
                },
              ],
              nextPageToken: "page-2",
              historyId: "102",
            },
          };
        }
        return {
          ok: true,
          data: {
            id: path.includes("msg-2") ? "msg-2" : "msg-1",
            threadId: "thread-1",
            internalDate: "1730000000000",
            payload: {
              headers: [
                { name: "From", value: "lead@example.test" },
                { name: "Subject", value: "Re: Hello" },
              ],
              mimeType: "text/plain",
              body: { data: encode("Thanks for the note.") },
            },
          },
        };
      },
    );

    const result = await syncGmailConnection(connection, "access-token");
    expect(result.processed).toBe(2);
    expect(result.matched).toBe(2);
    expect(insertedInbound[0]?.lead_id).toBe("lead-1");
    expect(leadUpdates[0]).toMatchObject({ has_replied: true });
    expect(pausedTasks).toBe(true);
    expect(mocks.createNotification).toHaveBeenCalled();
    expect(cursorUpdates.some((row) => row.history_id === "102")).toBe(true);
  });

  it("keeps the history cursor until a batch is fully processed", async () => {
    process.env.GMAIL_SYNC_BATCH_LIMIT = "1";
    mocks.gmailApiGet.mockImplementation(
      async (_token: string, path: string) => {
        if (path.startsWith("/history?")) {
          return {
            ok: true,
            data: {
              history: [
                { id: "101", messagesAdded: [{ message: { id: "msg-1" } }] },
                { id: "102", messagesAdded: [{ message: { id: "msg-2" } }] },
              ],
              historyId: "102",
            },
          };
        }
        return {
          ok: true,
          data: {
            id: path.includes("msg-2") ? "msg-2" : "msg-1",
            threadId: "thread-1",
            internalDate: "1730000000000",
            payload: {
              headers: [{ name: "From", value: "lead@example.test" }],
              mimeType: "text/plain",
              body: { data: encode("Thanks") },
            },
          },
        };
      },
    );

    const result = await syncGmailConnection(connection, "access-token");
    expect(result.processed).toBe(1);
    expect(insertedInbound).toHaveLength(1);
    expect(cursorUpdates.some((row) => row.history_id === "102")).toBe(false);
    expect(cursorUpdates.some((row) => row.history_id === "100")).toBe(true);
  });

  it("loads outbound history and leads only for the connection organization", async () => {
    const organizationFilters: string[] = [];
    mocks.createSupabaseServiceClient.mockReturnValue({
      from: (table: string) => {
        const query = createQuery(table);
        const originalEq = query.eq;
        query.eq = (column: string, value: string) => {
          if (column === "organization_id") {
            organizationFilters.push(`${table}:${value}`);
          }
          return originalEq(column, value);
        };
        return query;
      },
    });
    mocks.gmailApiGet.mockImplementation(
      async (_token: string, path: string) => {
        if (path.startsWith("/history?")) {
          return {
            ok: true,
            data: { history: [], historyId: "100" },
          };
        }
        throw new Error("no messages expected");
      },
    );

    await syncGmailConnection(connection, "access-token");
    expect(organizationFilters).toContain(
      `email_send_attempts:${connection.organization_id}`,
    );
    expect(organizationFilters).toContain(
      `leads:${connection.organization_id}`,
    );
    expect(
      organizationFilters.some((entry) =>
        entry.includes("10000000-0000-4000-8000-000000000099"),
      ),
    ).toBe(false);
  });

  it("recovers from an expired history cursor without downloading the full mailbox", async () => {
    mocks.gmailApiGet.mockImplementation(
      async (_token: string, path: string) => {
        if (path.startsWith("/history?")) {
          return {
            ok: false,
            status: 404,
            retryable: false,
            errorCode: "GMAIL_NOT_FOUND",
          };
        }
        if (path.startsWith("/messages?")) {
          expect(path).toContain("maxResults=25");
          return { ok: true, data: { messages: [{ id: "msg-9" }] } };
        }
        if (path === "/profile") {
          return { ok: true, data: { historyId: "500" } };
        }
        return {
          ok: true,
          data: {
            id: "msg-9",
            threadId: "thread-x",
            internalDate: "1730000000000",
            payload: {
              headers: [{ name: "From", value: "unknown@example.test" }],
              mimeType: "text/plain",
              body: { data: encode("Hello") },
            },
          },
        };
      },
    );

    const result = await syncGmailConnection(connection, "access-token");
    expect(result.recovered).toBe(true);
    expect(result.unmatched).toBe(1);
  });

  it("skips duplicate Gmail message IDs", async () => {
    inboundIds.add("msg-1");
    mocks.gmailApiGet.mockImplementation(
      async (_token: string, path: string) => {
        if (path.startsWith("/history?")) {
          return {
            ok: true,
            data: {
              history: [
                { id: "101", messagesAdded: [{ message: { id: "msg-1" } }] },
              ],
              historyId: "101",
            },
          };
        }
        throw new Error("duplicate messages should not be fetched");
      },
    );

    const result = await syncGmailConnection(connection, "access-token");
    expect(result.processed).toBe(0);
  });

  it("prevents overlapping synchronization jobs", async () => {
    lockClaimed = false;
    await expect(
      syncGmailConnection(connection, "access-token"),
    ).rejects.toMatchObject({ code: "GMAIL_SYNC_IN_PROGRESS" });
  });

  it("requires reauthorization when readonly scope is missing", async () => {
    await expect(
      syncGmailConnection(
        {
          ...connection,
          granted_scopes: ["https://www.googleapis.com/auth/gmail.send"],
        },
        "access-token",
      ),
    ).rejects.toMatchObject({ code: "GMAIL_REAUTH_REQUIRED" });
  });

  it("surfaces retryable Gmail API failures", async () => {
    mocks.gmailApiGet.mockResolvedValue({
      ok: false,
      status: 429,
      retryable: true,
      errorCode: "GMAIL_API_TRANSIENT",
    });
    await expect(
      syncGmailConnection(connection, "access-token"),
    ).rejects.toBeInstanceOf(AppError);
  });
});
