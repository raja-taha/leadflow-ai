import "server-only";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { qualifyLead } from "@/services/qualification.service";

export function scheduleLeadQualification(leadId: string): void {
  after(async () => {
    try {
      await qualifyLead(leadId);
    } catch (error) {
      logger.error(
        error instanceof AppError
          ? `qualification.background_job_failed:${error.code}`
          : "qualification.background_job_failed:unexpected",
      );
    } finally {
      revalidatePath(`/dashboard/leads/${leadId}`);
      revalidatePath("/dashboard/leads");
    }
  });
}
