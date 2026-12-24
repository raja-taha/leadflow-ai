import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  DEFAULT_TIMEZONE,
  isValidTimeZone,
  zonedLocalDateTimeToUtcIso,
} from "@/lib/timezone";

export const followupStatuses = [
  "pending",
  "completed",
  "cancelled",
  "paused",
] as const;
export const followupPriorities = ["low", "medium", "high"] as const;
export const followupBuckets = [
  "all",
  "today",
  "upcoming",
  "overdue",
  "completed",
  "cancelled",
  "paused",
] as const;

const optionalText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .optional()
    .transform((value) => value || null);

const assignedMemberSchema = z
  .union([z.string().uuid(), z.literal(""), z.null(), z.undefined()])
  .transform((value) => (typeof value === "string" && value ? value : null));

export const followupIdSchema = z.string().uuid();

export const followupMutationSchema = z.object({
  leadId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  description: optionalText(2000),
  dueAtLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  assignedTo: assignedMemberSchema,
  priority: z.enum(followupPriorities).default("medium"),
});

export const followupUpdateSchema = followupMutationSchema.extend({
  taskId: z.string().uuid(),
});

export const followupListQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(followupStatuses).optional(),
  priority: z.enum(followupPriorities).optional(),
  assignee: z.union([z.literal("unassigned"), z.string().uuid()]).optional(),
  bucket: z.enum(followupBuckets).default("all"),
  dueFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dueTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  sortBy: z
    .enum(["due_at", "title", "priority", "status", "created_at"])
    .default("due_at"),
  direction: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export type FollowupListQuery = z.infer<typeof followupListQuerySchema>;
export type SearchParams = Record<string, string | string[] | undefined>;

export function parseFollowupListQuery(
  params: SearchParams,
): FollowupListQuery {
  const firstValue = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const status = firstValue(params.status);
  const priority = firstValue(params.priority);
  const assignee = firstValue(params.assignee);
  const bucket = firstValue(params.bucket);
  const dueFrom = firstValue(params.dueFrom);
  const dueTo = firstValue(params.dueTo);

  const result = followupListQuerySchema.safeParse({
    q: firstValue(params.q) ?? "",
    status: status || undefined,
    priority: priority || undefined,
    assignee: assignee || undefined,
    bucket: bucket || undefined,
    dueFrom: dueFrom || undefined,
    dueTo: dueTo || undefined,
    sortBy: firstValue(params.sortBy) || undefined,
    direction: firstValue(params.direction) || undefined,
    page: firstValue(params.page) || undefined,
  });

  if (!result.success) {
    throw new AppError(
      "One or more follow-up filters are invalid.",
      "INVALID_FOLLOWUP_QUERY",
      400,
    );
  }

  return result.data;
}

export function sanitizeFollowupSearchTerm(value: string): string {
  return value
    .replace(/[^\p{L}\p{M}\p{N}@.+\-\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export function dueAtFromLocal(
  dueAtLocal: string,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  if (!isValidTimeZone(timeZone)) {
    throw new AppError(
      "The organization timezone is invalid.",
      "INVALID_TIMEZONE",
      400,
    );
  }
  try {
    return zonedLocalDateTimeToUtcIso(dueAtLocal, timeZone);
  } catch {
    throw new AppError(
      "Enter a valid follow-up due date and time.",
      "INVALID_FOLLOWUP_DUE_AT",
      400,
    );
  }
}

export function isOverdue(
  status: string,
  dueAt: string,
  now: Date = new Date(),
): boolean {
  return status === "pending" && new Date(dueAt).getTime() < now.getTime();
}

export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, "Enter a valid IANA timezone.");
