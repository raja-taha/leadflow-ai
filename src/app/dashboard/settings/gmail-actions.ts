"use server";

import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { disconnectCurrentMemberGmail } from "@/services/gmail.service";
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
