"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  cancelFollowupTask,
  completeFollowupTask,
  createFollowupTask,
  deleteFollowupTask,
  reopenFollowupTask,
  updateFollowupTask,
  updateOrganizationTimeZone,
} from "@/services/followup.service";
import {
  recommendLeadFollowup,
  scheduleRecommendedFollowup,
} from "@/services/followup-recommendation.service";
import { markNotificationRead } from "@/services/notification.service";
import type { FollowupActionState } from "@/types/followup";

function formValues(formData: FormData): Record<string, FormDataEntryValue> {
  return Object.fromEntries(formData.entries());
}

function actionError(error: unknown): FollowupActionState {
  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      logger.error(`followup.action_failed:${error.code}`);
    }
    return {
      error:
        error.statusCode < 500 || error.statusCode === 502
          ? error.message
          : "The follow-up action could not be completed. Please retry.",
    };
  }
  logger.error("followup.action_failed:unexpected");
  return {
    error: "The follow-up action could not be completed. Please retry.",
  };
}

function revalidateFollowups(leadId?: string) {
  revalidatePath("/dashboard/follow-ups");
  revalidatePath("/dashboard");
  if (leadId) {
    revalidatePath(`/dashboard/leads/${leadId}`);
  }
}

export async function createFollowupAction(
  _previous: FollowupActionState,
  formData: FormData,
): Promise<FollowupActionState> {
  try {
    const task = await createFollowupTask(formValues(formData));
    revalidateFollowups(task.lead_id);
  } catch (error) {
    return actionError(error);
  }
  redirect("/dashboard/follow-ups");
}

export async function createLeadFollowupAction(
  _previous: FollowupActionState,
  formData: FormData,
): Promise<FollowupActionState> {
  const leadId = formData.get("leadId");
  try {
    await createFollowupTask(formValues(formData));
    if (typeof leadId === "string") {
      revalidateFollowups(leadId);
    }
    return { success: "Follow-up task created." };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateFollowupAction(
  _previous: FollowupActionState,
  formData: FormData,
): Promise<FollowupActionState> {
  try {
    const task = await updateFollowupTask(formValues(formData));
    revalidateFollowups(task.lead_id);
    revalidatePath(`/dashboard/follow-ups/${task.id}`);
  } catch (error) {
    return actionError(error);
  }
  redirect("/dashboard/follow-ups");
}

export async function followupStatusAction(
  _previous: FollowupActionState,
  formData: FormData,
): Promise<FollowupActionState> {
  const taskId = formData.get("taskId");
  const intent = formData.get("intent");
  const leadId = formData.get("leadId");
  try {
    if (intent === "complete") {
      await completeFollowupTask(taskId);
    } else if (intent === "cancel") {
      await cancelFollowupTask(taskId);
    } else if (intent === "reopen") {
      await reopenFollowupTask(taskId);
    } else if (intent === "delete") {
      await deleteFollowupTask(taskId);
    } else {
      return { error: "Choose a valid follow-up action." };
    }
    revalidateFollowups(typeof leadId === "string" ? leadId : undefined);
    return { success: "Follow-up updated." };
  } catch (error) {
    return actionError(error);
  }
}

export async function recommendFollowupAction(
  _previous: FollowupActionState,
  formData: FormData,
): Promise<FollowupActionState> {
  const leadId = formData.get("leadId");
  if (typeof leadId !== "string") {
    return { error: "The lead ID is invalid." };
  }
  try {
    await recommendLeadFollowup(leadId);
    revalidateFollowups(leadId);
    return { success: "Recommendation ready for review." };
  } catch (error) {
    return actionError(error);
  }
}

export async function scheduleRecommendationAction(
  _previous: FollowupActionState,
  formData: FormData,
): Promise<FollowupActionState> {
  const recommendationId = formData.get("recommendationId");
  const dueAtLocal = formData.get("dueAtLocal");
  const leadId = formData.get("leadId");
  if (typeof recommendationId !== "string" || typeof dueAtLocal !== "string") {
    return { error: "Review the suggested follow-up time before scheduling." };
  }
  try {
    await scheduleRecommendedFollowup({
      recommendationId,
      dueAtLocal,
      assignedTo:
        typeof formData.get("assignedTo") === "string"
          ? String(formData.get("assignedTo"))
          : null,
    });
    revalidateFollowups(typeof leadId === "string" ? leadId : undefined);
    return { success: "Recommended follow-up scheduled." };
  } catch (error) {
    return actionError(error);
  }
}

export async function updateTimezoneAction(
  _previous: FollowupActionState,
  formData: FormData,
): Promise<FollowupActionState> {
  try {
    await updateOrganizationTimeZone(formData.get("timezone"));
    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard/follow-ups");
    return { success: "Timezone saved." };
  } catch (error) {
    return actionError(error);
  }
}

export async function markNotificationReadAction(formData: FormData) {
  const notificationId = formData.get("notificationId");
  if (typeof notificationId === "string") {
    await markNotificationRead(notificationId);
    revalidatePath("/dashboard");
  }
}
