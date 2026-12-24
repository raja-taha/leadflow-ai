"use server";

import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  approveEmailDraft,
  generateEmailDraft,
  getLeadEmailDrafts,
  regenerateEmailDraft,
  rejectEmailDraft,
  saveEmailDraft,
} from "@/services/email-draft.service";
import type { EmailDraftActionState } from "@/types/email-draft";

function actionError(error: unknown): EmailDraftActionState {
  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      logger.error(`email_draft.action_failed:${error.code}`);
    }
    return {
      error:
        error.statusCode < 500 ||
        error.statusCode === 502 ||
        error.statusCode === 429
          ? error.message
          : "The email draft action could not be completed. Please retry.",
    };
  }
  logger.error("email_draft.action_failed:unexpected");
  return {
    error: "The email draft action could not be completed. Please retry.",
  };
}

async function withDrafts(
  leadId: string,
  activeDraftId: string | undefined,
  success: string,
): Promise<EmailDraftActionState> {
  const drafts = await getLeadEmailDrafts(leadId);
  revalidatePath(`/dashboard/leads/${leadId}`);
  return { success, drafts, activeDraftId };
}

export async function emailDraftWorkflowAction(
  _previousState: EmailDraftActionState,
  formData: FormData,
): Promise<EmailDraftActionState> {
  const leadId = formData.get("leadId");
  const intent = formData.get("intent");
  if (typeof leadId !== "string") {
    return { error: "The lead ID is invalid." };
  }

  try {
    if (intent === "generate") {
      const draft = await generateEmailDraft({
        leadId,
        tone: formData.get("tone") || undefined,
        objective: formData.get("objective"),
      });
      return withDrafts(
        leadId,
        draft.id,
        "Draft generated. Review it before approval.",
      );
    }

    if (intent === "save") {
      const draft = await saveEmailDraft({
        draftId: formData.get("draftId"),
        subject: formData.get("subject"),
        body: formData.get("body"),
        tone: formData.get("tone"),
        objective: formData.get("objective"),
      });
      return withDrafts(
        leadId,
        draft.id,
        draft.status === "draft"
          ? "Draft saved. Approval is required before any later send step."
          : "Draft saved.",
      );
    }

    if (intent === "regenerate") {
      const draft = await regenerateEmailDraft({
        draftId: formData.get("draftId"),
        leadId,
        tone: formData.get("tone") || undefined,
        objective: formData.get("objective"),
      });
      return withDrafts(leadId, draft.id, "Draft regenerated for review.");
    }

    if (intent === "approve") {
      const draft = await approveEmailDraft(formData.get("draftId"));
      return withDrafts(
        leadId,
        draft.id,
        "Draft approved. Confirm send separately if you want to email this lead.",
      );
    }

    if (intent === "reject") {
      const draft = await rejectEmailDraft(formData.get("draftId"));
      return withDrafts(leadId, draft.id, "Draft rejected. It cannot be sent.");
    }

    return { error: "Choose a valid draft action." };
  } catch (error) {
    return actionError(error);
  }
}
