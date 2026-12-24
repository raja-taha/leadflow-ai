import { z } from "zod";

const supabaseEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: z.string().url(),
});

const aiEnvSchema = z.object({
  AI_PROVIDER: z.enum(["openai"]).default("openai"),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_MODEL: z.string().min(1).default("gpt-4.1-mini"),
});

const supabaseServiceEnvSchema = supabaseEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
});

const followupCronEnvSchema = z.object({
  FOLLOWUP_CRON_SECRET: z.string().min(16),
});

const gmailOAuthEnvSchema = supabaseEnvSchema.extend({
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_REDIRECT_URI: z.string().url(),
  GMAIL_TOKEN_ENCRYPTION_KEY: z.string().min(32),
  GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS: z.string().min(32).optional(),
});

const gmailEncryptionEnvSchema = z.object({
  GMAIL_TOKEN_ENCRYPTION_KEY: z.string().min(32),
  GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS: z.string().min(32).optional(),
});

const gmailSyncEnvSchema = z.object({
  GMAIL_SYNC_CRON_SECRET: z.string().min(16).optional(),
  FOLLOWUP_CRON_SECRET: z.string().min(16).optional(),
  GMAIL_SYNC_BATCH_LIMIT: z.coerce.number().int().min(1).max(100).default(25),
});

const serverEnvSchema = supabaseEnvSchema.extend(aiEnvSchema.shape).extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
});

export type AIEnv = z.infer<typeof aiEnvSchema>;
export type FollowupCronEnv = z.infer<typeof followupCronEnvSchema>;
export type GmailOAuthEnv = z.infer<typeof gmailOAuthEnvSchema>;
export type GmailEncryptionEnv = {
  current: string;
  previous?: string;
};
export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type SupabaseEnv = z.infer<typeof supabaseEnvSchema>;
export type SupabaseServiceEnv = z.infer<typeof supabaseServiceEnvSchema>;

export function validateSupabaseEnv(
  input: Record<string, string | undefined>,
): SupabaseEnv {
  const result = supabaseEnvSchema.safeParse(input);

  if (!result.success) {
    const invalidNames = [
      ...new Set(result.error.issues.map((issue) => issue.path.join("."))),
    ];
    throw new Error(
      `Invalid Supabase environment variables: ${invalidNames.join(", ")}`,
    );
  }

  return result.data;
}

export function validateServerEnv(
  input: Record<string, string | undefined>,
): ServerEnv {
  const result = serverEnvSchema.safeParse(input);

  if (!result.success) {
    const invalidNames = [
      ...new Set(result.error.issues.map((issue) => issue.path.join("."))),
    ];
    throw new Error(
      `Invalid server environment variables: ${invalidNames.join(", ")}`,
    );
  }

  return result.data;
}

export function getAIEnv(): AIEnv {
  const result = aiEnvSchema.safeParse(process.env);
  if (!result.success) {
    const invalidNames = [
      ...new Set(result.error.issues.map((issue) => issue.path.join("."))),
    ];
    throw new Error(
      `Invalid AI environment variables: ${invalidNames.join(", ")}`,
    );
  }

  return result.data;
}

export function validateSupabaseServiceEnv(
  input: Record<string, string | undefined>,
): SupabaseServiceEnv {
  const result = supabaseServiceEnvSchema.safeParse(input);

  if (!result.success) {
    const invalidNames = [
      ...new Set(result.error.issues.map((issue) => issue.path.join("."))),
    ];
    throw new Error(
      `Invalid Supabase service environment variables: ${invalidNames.join(", ")}`,
    );
  }

  return result.data;
}

export function getSupabaseEnv(): SupabaseEnv {
  return validateSupabaseEnv(process.env);
}

export function getSupabaseServiceEnv(): SupabaseServiceEnv {
  return validateSupabaseServiceEnv(process.env);
}

export function getGmailOAuthEnv(): GmailOAuthEnv {
  const result = gmailOAuthEnvSchema.safeParse(process.env);
  if (!result.success) {
    const invalidNames = [
      ...new Set(result.error.issues.map((issue) => issue.path.join("."))),
    ];
    throw new Error(
      `Invalid Gmail environment variables: ${invalidNames.join(", ")}`,
    );
  }
  return result.data;
}

export function getGmailTokenEncryptionKeys(): GmailEncryptionEnv {
  const result = gmailEncryptionEnvSchema.safeParse({
    GMAIL_TOKEN_ENCRYPTION_KEY: process.env.GMAIL_TOKEN_ENCRYPTION_KEY,
    GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS:
      process.env.GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS || undefined,
  });
  if (!result.success) {
    throw new Error(
      "Invalid Gmail environment variables: GMAIL_TOKEN_ENCRYPTION_KEY",
    );
  }
  return {
    current: result.data.GMAIL_TOKEN_ENCRYPTION_KEY,
    previous: result.data.GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS,
  };
}

export function isGmailConfigured(): boolean {
  return gmailOAuthEnvSchema.safeParse(process.env).success;
}

export function getGmailSyncEnv(): { cronSecret: string; batchLimit: number } {
  const result = gmailSyncEnvSchema.safeParse(process.env);
  const cronSecret = result.success
    ? (result.data.GMAIL_SYNC_CRON_SECRET ?? result.data.FOLLOWUP_CRON_SECRET)
    : undefined;
  if (!cronSecret) {
    throw new Error(
      "Invalid Gmail sync environment variables: GMAIL_SYNC_CRON_SECRET",
    );
  }
  return {
    cronSecret,
    batchLimit: result.success ? result.data.GMAIL_SYNC_BATCH_LIMIT : 25,
  };
}

export function getFollowupCronEnv(): FollowupCronEnv {
  const result = followupCronEnvSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error(
      "Invalid follow-up cron environment variables: FOLLOWUP_CRON_SECRET",
    );
  }
  return result.data;
}

export function getServerEnv(): ServerEnv {
  return validateServerEnv(process.env);
}
