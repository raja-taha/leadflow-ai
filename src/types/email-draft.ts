import type { Database } from "@/lib/supabase/database.types";
import type { EmailDraftOutput } from "@/services/email-draft.validation";

export type EmailDraft = Database["public"]["Tables"]["email_drafts"]["Row"];

export type EmailDraftActionState = {
  error?: string;
  success?: string;
  drafts?: EmailDraft[];
  activeDraftId?: string;
};

export type GeneratedEmailDraft = EmailDraftOutput;
