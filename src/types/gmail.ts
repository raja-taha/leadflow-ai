import type { Database } from "@/lib/supabase/database.types";

export type GmailConnectionPublic = Omit<
  Database["public"]["Tables"]["gmail_connections"]["Row"],
  "encrypted_access_token" | "encrypted_refresh_token"
>;

export type EmailSendAttempt =
  Database["public"]["Tables"]["email_send_attempts"]["Row"];

export type GmailConnectionSummary = {
  connected: boolean;
  emailAddress: string | null;
  status: GmailConnectionPublic["status"] | "unconfigured" | "unavailable";
};

export type EmailSendActionState = {
  error?: string;
  success?: string;
  attempt?: EmailSendAttempt;
  draftStatus?: string;
};

export type GmailDisconnectActionState = {
  error?: string;
  success?: string;
};
