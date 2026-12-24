"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { createLead, deleteLead, updateLead } from "@/services/lead.service";
import {
  leadMutationSchema,
  leadUpdateSchema,
} from "@/services/lead.validation";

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

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/leads");
  redirect(`/dashboard/leads/${lead.id}`);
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
