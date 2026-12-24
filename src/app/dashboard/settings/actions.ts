"use server";

import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { updateOrganizationProfile } from "@/services/organization-profile.service";
import type { OrganizationProfileActionState } from "@/types/organization-profile";

export async function updateAgencyProfileAction(
  _previousState: OrganizationProfileActionState,
  formData: FormData,
): Promise<OrganizationProfileActionState> {
  try {
    await updateOrganizationProfile({
      businessName: formData.get("businessName") ?? "",
      businessDescription: formData.get("businessDescription") ?? "",
      websiteUrl: formData.get("websiteUrl") ?? "",
      servicesOffered: formData.get("servicesOffered") ?? "",
      targetAudience: formData.get("targetAudience") ?? "",
      emailSignature: formData.get("emailSignature") ?? "",
      defaultEmailTone: formData.get("defaultEmailTone") ?? "",
    });
    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard/leads");
    return { success: "Agency profile saved." };
  } catch (error) {
    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        logger.error(`agency_profile.action_failed:${error.code}`);
      }
      return {
        error:
          error.statusCode < 500
            ? error.message
            : "The agency profile could not be saved. Please retry.",
      };
    }
    logger.error("agency_profile.action_failed:unexpected");
    return { error: "The agency profile could not be saved. Please retry." };
  }
}
