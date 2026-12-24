import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  getOrganizationContext: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("@/lib/security/organization-context", () => ({
  getOrganizationContext: mocks.getOrganizationContext,
}));
vi.mock("@/services/notification.service", () => ({
  createNotification: vi.fn(),
}));

import { AppError } from "@/lib/errors";
import {
  cancelFollowupTask,
  completeFollowupTask,
  createFollowupTask,
  reopenFollowupTask,
  updateFollowupTask,
} from "./followup.service";

const organizationId = "10000000-0000-4000-8000-000000000001";
const otherOrganizationId = "10000000-0000-4000-8000-000000000099";
const leadId = "20000000-0000-4000-8000-000000000002";
const taskId = "30000000-0000-4000-8000-000000000003";
const memberId = "40000000-0000-4000-8000-000000000004";

let leadFound: boolean;
let memberFound: boolean;
let task: Record<string, unknown> | null;
let leadFilter: (column: string, value: string) => void;

function makeTask(overrides: Record<string, unknown> = {}) {
  return {
    id: taskId,
    organization_id: organizationId,
    lead_id: leadId,
    assigned_to: null,
    title: "Call the lead",
    description: "Ask about scope.",
    due_at: "2026-12-25T10:00:00.000Z",
    status: "pending",
    priority: "medium",
    source: "manual",
    recommendation_id: null,
    created_at: "2026-12-24T00:00:00.000Z",
    updated_at: "2026-12-24T00:00:00.000Z",
    ...overrides,
  };
}

function createQuery(table: string) {
  const filters: Record<string, string> = {};
  let pendingInsert: Record<string, unknown> | null = null;
  let pendingUpdate: Record<string, unknown> | null = null;
  const query = {
    select: vi.fn(() => query),
    insert: vi.fn((row: Record<string, unknown>) => {
      pendingInsert = row;
      task = makeTask(row);
      return query;
    }),
    update: vi.fn((row: Record<string, unknown>) => {
      pendingUpdate = row;
      return query;
    }),
    delete: vi.fn(() => query),
    eq: vi.fn((column: string, value: string) => {
      filters[column] = value;
      if (table === "leads" && column === "organization_id") {
        leadFilter(column, value);
      }
      return query;
    }),
    is: vi.fn(() => query),
    ilike: vi.fn(() => query),
    gte: vi.fn(() => query),
    lte: vi.fn(() => query),
    gt: vi.fn(() => query),
    lt: vi.fn(() => query),
    in: vi.fn(() => query),
    order: vi.fn(() => query),
    range: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn(async () => {
      if (table === "organizations") {
        return { data: { timezone: "UTC" }, error: null };
      }
      if (table === "leads") {
        return {
          data: leadFound
            ? { id: leadId, name: "Taylor", status: "new" }
            : null,
          error: null,
        };
      }
      if (table === "organization_members") {
        return {
          data: memberFound ? { user_id: memberId } : null,
          error: null,
        };
      }
      if (table === "followup_tasks") {
        if (
          task &&
          Object.entries(filters).every(
            ([column, value]) => task?.[column] === value,
          )
        ) {
          if (pendingUpdate) {
            task = { ...task, ...pendingUpdate };
          }
          return { data: task, error: null };
        }
        return { data: null, error: null };
      }
      return { data: null, error: null };
    }),
    single: vi.fn(async () => ({
      data: pendingInsert ? task : null,
      error: null,
    })),
  };
  return query;
}

describe("follow-up service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leadFound = true;
    memberFound = true;
    task = makeTask();
    leadFilter = vi.fn();
    mocks.getOrganizationContext.mockResolvedValue({
      userId: memberId,
      userEmail: "member@example.test",
      organizationId,
      organizationName: "Org A",
      organizationSlug: "org-a",
      role: "member",
    });
    mocks.createSupabaseServerClient.mockResolvedValue({
      from(table: string) {
        return createQuery(table);
      },
      rpc: vi.fn(async () => ({ data: [], error: null })),
    });
  });

  it("creates a task in the resolved organization", async () => {
    task = null;
    const created = await createFollowupTask({
      leadId,
      title: "Call the lead",
      description: "Ask about scope.",
      dueAtLocal: "2026-12-25T10:00",
      assignedTo: "",
      priority: "high",
    });

    expect(created.title).toBe("Call the lead");
    expect(created.organization_id).toBe(organizationId);
    expect(leadFilter).toHaveBeenCalledWith("organization_id", organizationId);
  });

  it("edits an existing task", async () => {
    const updated = await updateFollowupTask({
      taskId,
      leadId,
      title: "Updated follow-up",
      description: "Ask about budget.",
      dueAtLocal: "2026-12-26T11:00",
      assignedTo: "",
      priority: "low",
    });

    expect(updated.title).toBe("Updated follow-up");
    expect(updated.priority).toBe("low");
  });

  it("completes, cancels, and reopens tasks", async () => {
    await expect(completeFollowupTask(taskId)).resolves.toMatchObject({
      status: "completed",
    });
    task = makeTask({ status: "completed" });
    await expect(reopenFollowupTask(taskId)).resolves.toMatchObject({
      status: "pending",
    });
    task = makeTask();
    await expect(cancelFollowupTask(taskId)).resolves.toMatchObject({
      status: "cancelled",
    });
  });

  it("rejects assignees outside the organization", async () => {
    memberFound = false;
    await expect(
      createFollowupTask({
        leadId,
        title: "Call the lead",
        description: "",
        dueAtLocal: "2026-12-25T10:00",
        assignedTo: memberId,
        priority: "medium",
      }),
    ).rejects.toMatchObject({ code: "INVALID_FOLLOWUP_ASSIGNEE" });
  });

  it("hides tasks from another organization", async () => {
    task = makeTask({ organization_id: otherOrganizationId });
    await expect(completeFollowupTask(taskId)).rejects.toBeInstanceOf(AppError);
  });
});
