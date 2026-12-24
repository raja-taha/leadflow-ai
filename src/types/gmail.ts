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
  grantedScopes: string[];
  needsReauthorization: boolean;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  syncStatus: string | null;
};

export type InboundEmail =
  Database["public"]["Tables"]["inbound_emails"]["Row"];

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
