"use server";

import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { associateInboundEmail } from "@/services/inbound-email.service";
import { syncCurrentMemberGmail } from "@/services/gmail-sync.service";

export type InboundActionState = {
  error?: string;
  success?: string;
};

export async function syncGmailInboxAction(
  _previous: InboundActionState,
  formData: FormData,
): Promise<InboundActionState> {
  const leadId = formData.get("leadId");
  try {
    const result = await syncCurrentMemberGmail();
    if (typeof leadId === "string") {
      revalidatePath(`/dashboard/leads/${leadId}`);
    }
    revalidatePath("/dashboard/settings");
    return {
      success: `Synchronization finished. Processed ${result.processed} message${result.processed === 1 ? "" : "s"}.`,
    };
  } catch (error) {
    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        logger.error(`gmail_sync.action_failed:${error.code}`);
      }
      return {
        error:
          error.statusCode < 500
            ? error.message
            : "Gmail synchronization could not be completed. Please retry.",
      };
    }
    logger.error("gmail_sync.action_failed:unexpected");
    return {
      error: "Gmail synchronization could not be completed. Please retry.",
    };
  }
}

export async function associateInboundEmailAction(
  _previous: InboundActionState,
  formData: FormData,
): Promise<InboundActionState> {
  const leadId = formData.get("leadId");
  try {
    await associateInboundEmail({
      inboundEmailId: formData.get("inboundEmailId"),
      leadId,
    });
    if (typeof leadId === "string") {
      revalidatePath(`/dashboard/leads/${leadId}`);
    }
    revalidatePath("/dashboard/settings");
    return { success: "Inbound email associated with this lead." };
  } catch (error) {
    if (error instanceof AppError) {
      return {
        error:
          error.statusCode < 500
            ? error.message
            : "The inbound email could not be associated. Please retry.",
      };
    }
    return {
      error: "The inbound email could not be associated. Please retry.",
    };
  }
}
