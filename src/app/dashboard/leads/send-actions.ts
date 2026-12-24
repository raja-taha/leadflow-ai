"use server";

import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  reconcileUnknownEmailSend,
  sendApprovedEmailDraft,
} from "@/services/email-sending.service";
import type { EmailSendActionState } from "@/types/gmail";

function actionError(error: unknown): EmailSendActionState {
  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      logger.error(`email_send.action_failed:${error.code}`);
    }
    return {
      error:
        error.statusCode < 500 || error.statusCode === 502
          ? error.message
          : "The email could not be sent. Please retry.",
    };
  }
  logger.error("email_send.action_failed:unexpected");
  return { error: "The email could not be sent. Please retry." };
}

export async function sendApprovedEmailAction(
  _previousState: EmailSendActionState,
  formData: FormData,
): Promise<EmailSendActionState> {
  const leadId = formData.get("leadId");
  try {
    const attempt = await sendApprovedEmailDraft({
      draftId: formData.get("draftId"),
      confirmed: formData.get("confirmed"),
    });
    if (typeof leadId === "string") {
      revalidatePath(`/dashboard/leads/${leadId}`);
    }
    return {
      success: "Email sent.",
      attempt,
      draftStatus: "sent",
    };
  } catch (error) {
    if (typeof leadId === "string") {
      revalidatePath(`/dashboard/leads/${leadId}`);
    }
    return actionError(error);
  }
}

export async function reconcileEmailSendAction(
  _previousState: EmailSendActionState,
  formData: FormData,
): Promise<EmailSendActionState> {
  const leadId = formData.get("leadId");
  try {
    const attempt = await reconcileUnknownEmailSend({
      attemptId: formData.get("attemptId"),
      decision: formData.get("decision"),
      confirmed: formData.get("confirmed"),
    });
    if (typeof leadId === "string") {
      revalidatePath(`/dashboard/leads/${leadId}`);
    }
    return {
      success:
        attempt.status === "sent"
          ? "Send recorded as delivered."
          : "Send marked as not delivered. You can confirm a new send if needed.",
      attempt,
      draftStatus: attempt.status === "sent" ? "sent" : "approved",
    };
  } catch (error) {
    if (typeof leadId === "string") {
      revalidatePath(`/dashboard/leads/${leadId}`);
    }
    return actionError(error);
  }
}
