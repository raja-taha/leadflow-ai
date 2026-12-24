"use server";

import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { disconnectCurrentMemberGmail } from "@/services/gmail.service";
import { syncCurrentMemberGmail } from "@/services/gmail-sync.service";
import type { GmailDisconnectActionState } from "@/types/gmail";

export async function disconnectGmailAction(
  _previousState: GmailDisconnectActionState,
  _formData: FormData,
): Promise<GmailDisconnectActionState> {
  void _previousState;
  void _formData;
  try {
    await disconnectCurrentMemberGmail();
    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard/leads");
    return { success: "Gmail disconnected." };
  } catch (error) {
    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        logger.error(`gmail.disconnect_failed:${error.code}`);
      }
      return {
        error:
          error.statusCode < 500
            ? error.message
            : "Gmail could not be disconnected. Please retry.",
      };
    }
    logger.error("gmail.disconnect_failed:unexpected");
    return { error: "Gmail could not be disconnected. Please retry." };
  }
}

export async function syncGmailSettingsAction(
  _previousState: GmailDisconnectActionState,
  _formData: FormData,
): Promise<GmailDisconnectActionState> {
  void _previousState;
  void _formData;
  try {
    const result = await syncCurrentMemberGmail();
    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard/leads");
    return {
      success: `Synchronization finished. Processed ${result.processed} message${result.processed === 1 ? "" : "s"}.`,
    };
  } catch (error) {
    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        logger.error(`gmail_sync.settings_failed:${error.code}`);
      }
      return {
        error:
          error.statusCode < 500
            ? error.message
            : "Gmail synchronization could not be completed. Please retry.",
      };
    }
    logger.error("gmail_sync.settings_failed:unexpected");
    return {
      error: "Gmail synchronization could not be completed. Please retry.",
    };
  }
}
