import { z } from "zod";
import { AppError } from "@/lib/errors";

const leadStatuses = [
  "new",
  "contacted",
  "qualified",
  "converted",
  "lost",
] as const;
const leadTemperatures = ["hot", "warm", "cold"] as const;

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

export const leadMutationSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320).toLowerCase(),
  phone: optionalText(50),
  company: optionalText(200),
  source: optionalText(100),
  message: optionalText(10_000),
  status: z.enum(leadStatuses).default("new"),
  temperature: z.enum(leadTemperatures).default("warm"),
  assigned_to: assignedMemberSchema,
});

export const leadUpdateSchema = leadMutationSchema.extend({
  leadId: z.string().uuid(),
});

export const leadIdSchema = z.string().uuid();

export const leadListQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(leadStatuses).optional(),
  temperature: z.enum(leadTemperatures).optional(),
  assignee: z.union([z.literal("unassigned"), z.string().uuid()]).optional(),
  sortBy: z
    .enum(["created_at", "name", "company", "status", "temperature"])
    .default("created_at"),
  direction: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export type SearchParams = Record<string, string | string[] | undefined>;

export function parseLeadListQuery(params: SearchParams) {
  const firstValue = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const status = firstValue(params.status);
  const temperature = firstValue(params.temperature);
  const assignee = firstValue(params.assignee);

  const result = leadListQuerySchema.safeParse({
    q: firstValue(params.q) ?? "",
    status: status || undefined,
    temperature: temperature || undefined,
    assignee: assignee || undefined,
    sortBy: firstValue(params.sortBy) || undefined,
    direction: firstValue(params.direction) || undefined,
    page: firstValue(params.page) || undefined,
  });

  if (!result.success) {
    throw new AppError(
      "One or more lead filters are invalid.",
      "INVALID_LEAD_QUERY",
      400,
    );
  }

  return result.data;
}

export function sanitizeLeadSearchTerm(value: string): string {
  return value
    .replace(/[^\p{L}\p{M}\p{N}@.+\-\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}
