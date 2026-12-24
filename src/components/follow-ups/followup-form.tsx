"use client";

import { useActionState } from "react";
import {
  createFollowupAction,
  createLeadFollowupAction,
  updateFollowupAction,
} from "@/app/dashboard/follow-ups/actions";
import { toDateTimeLocalValue } from "@/lib/timezone";
import type {
  FollowupMemberOption,
  FollowupTaskListItem,
} from "@/types/followup";

const fieldClass =
  "mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]";

export function FollowupForm({
  task,
  members,
  leads,
  timeZone,
  leadId,
  stayOnLead = false,
  defaultDueAtLocal,
}: {
  task?: FollowupTaskListItem | null;
  members: FollowupMemberOption[];
  leads: Array<{ id: string; name: string }>;
  timeZone: string;
  leadId?: string;
  stayOnLead?: boolean;
  defaultDueAtLocal: string;
}) {
  const action = task
    ? updateFollowupAction
    : stayOnLead
      ? createLeadFollowupAction
      : createFollowupAction;
  const [state, formAction, isPending] = useActionState(action, {});
  const defaultDue = task
    ? toDateTimeLocalValue(task.due_at, timeZone)
    : defaultDueAtLocal;

  return (
    <form action={formAction} className="space-y-4">
      {task && <input name="taskId" type="hidden" value={task.id} />}
      {leadId ? (
        <input name="leadId" type="hidden" value={leadId} />
      ) : (
        <label className="block text-sm font-medium text-slate-700">
          Lead
          <select
            className={fieldClass}
            defaultValue={task?.lead_id ?? ""}
            name="leadId"
            required
          >
            <option value="">Select a lead</option>
            {leads.map((lead) => (
              <option key={lead.id} value={lead.id}>
                {lead.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-sm font-medium text-slate-700">
        Title
        <input
          className={fieldClass}
          defaultValue={task?.title ?? ""}
          maxLength={200}
          name="title"
          required
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Description
        <textarea
          className={`${fieldClass} min-h-24`}
          defaultValue={task?.description ?? ""}
          maxLength={2000}
          name="description"
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Due date and time ({timeZone})
          <input
            className={fieldClass}
            defaultValue={defaultDue}
            name="dueAtLocal"
            required
            type="datetime-local"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Priority
          <select
            className={fieldClass}
            defaultValue={task?.priority ?? "medium"}
            name="priority"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Assigned member
        <select
          className={fieldClass}
          defaultValue={task?.assigned_to ?? ""}
          name="assignedTo"
        >
          <option value="">Unassigned</option>
          {members.map((member) => (
            <option key={member.user_id} value={member.user_id}>
              {member.full_name ?? member.email ?? "Organization member"}
            </option>
          ))}
        </select>
      </label>
      {state.error && (
        <p className="text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      {state.success && (
        <p className="text-sm text-emerald-700" role="status">
          {state.success}
        </p>
      )}
      <button
        className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b] disabled:opacity-60"
        disabled={isPending}
        type="submit"
      >
        {isPending ? "Saving..." : task ? "Save follow-up" : "Create follow-up"}
      </button>
    </form>
  );
}
