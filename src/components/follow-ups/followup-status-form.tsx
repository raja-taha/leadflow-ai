"use client";

import { useActionState } from "react";
import { followupStatusAction } from "@/app/dashboard/follow-ups/actions";
import type { FollowupTask } from "@/types/followup";

export function FollowupStatusForm({
  task,
  canDelete,
}: {
  task: FollowupTask;
  canDelete: boolean;
}) {
  const [state, formAction, isPending] = useActionState(
    followupStatusAction,
    {},
  );

  return (
    <form action={formAction} className="flex flex-wrap gap-2">
      <input name="taskId" type="hidden" value={task.id} />
      <input name="leadId" type="hidden" value={task.lead_id} />
      {task.status === "pending" && (
        <>
          <button
            className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
            disabled={isPending}
            name="intent"
            type="submit"
            value="complete"
          >
            Complete
          </button>
          <button
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60"
            disabled={isPending}
            name="intent"
            type="submit"
            value="cancel"
          >
            Cancel
          </button>
        </>
      )}
      {(task.status === "completed" ||
        task.status === "cancelled" ||
        task.status === "paused") && (
        <button
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60"
          disabled={isPending}
          name="intent"
          type="submit"
          value="reopen"
        >
          Reopen
        </button>
      )}
      {canDelete && (
        <button
          className="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-60"
          disabled={isPending}
          name="intent"
          type="submit"
          value="delete"
        >
          Delete
        </button>
      )}
      {state.error && (
        <p className="w-full text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
