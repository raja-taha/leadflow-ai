"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { createLead, deleteLead, updateLead } from "@/services/lead.service";
import {
  getLeadQualification,
  qualifyLead,
} from "@/services/qualification.service";
import { scheduleLeadQualification } from "@/services/qualification.scheduler";
import {
  leadMutationSchema,
  leadUpdateSchema,
} from "@/services/lead.validation";
import type { QualificationActionState } from "@/types/qualification";

type LeadActionState = { error?: string };

function formValues(formData: FormData): Record<string, FormDataEntryValue> {
  return Object.fromEntries(formData.entries());
}

function actionError(error: unknown): LeadActionState {
  if (error instanceof AppError && error.statusCode < 500) {
    return { error: error.message };
  }
  throw error;
}

export async function createLeadAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  const parsed = leadMutationSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      error: "Review the lead details and enter a valid name and email.",
    };
  }

  let lead: { id: string };
  try {
    lead = await createLead(parsed.data);
  } catch (error) {
    return actionError(error);
  }

  try {
    scheduleLeadQualification(lead.id);
  } catch {
    logger.error("qualification.background_schedule_failed");
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/leads");
  redirect(`/dashboard/leads/${lead.id}`);
}

export async function analyzeLeadAction(
  _previousState: QualificationActionState,
  formData: FormData,
): Promise<QualificationActionState> {
  const leadId = formData.get("leadId");
  if (typeof leadId !== "string") {
    return { error: "The lead ID is invalid." };
  }

  try {
    await qualifyLead(leadId);
    const qualification = await getLeadQualification(leadId);
    revalidatePath(`/dashboard/leads/${leadId}`);
    return { qualification };
  } catch (error) {
    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        logger.error(`qualification.manual_action_failed:${error.code}`);
      }
      return {
        error:
          error.statusCode < 500
            ? error.message
            : "Analysis could not be completed. Please retry.",
      };
    }
    logger.error("qualification.manual_action_failed:unexpected");
    return { error: "Analysis could not be completed. Please retry." };
  }
}

export async function updateLeadAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  const parsed = leadUpdateSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      error: "Review the lead details and enter a valid name and email.",
    };
  }

  let lead: { id: string };
  try {
    lead = await updateLead(parsed.data);
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/leads");
  revalidatePath(`/dashboard/leads/${lead.id}`);
  redirect(`/dashboard/leads/${lead.id}`);
}

export async function deleteLeadAction(
  _previousState: LeadActionState,
  formData: FormData,
): Promise<LeadActionState> {
  const leadId = formData.get("leadId");
  if (typeof leadId !== "string") {
    return { error: "The lead ID is invalid." };
  }

  try {
    await deleteLead(leadId);
  } catch (error) {
    return actionError(error);
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/leads");
  redirect("/dashboard/leads");
}
