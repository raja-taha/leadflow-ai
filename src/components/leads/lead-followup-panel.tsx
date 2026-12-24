"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  recommendFollowupAction,
  scheduleRecommendationAction,
} from "@/app/dashboard/follow-ups/actions";
import { FollowupForm } from "@/components/follow-ups/followup-form";
import { FollowupStatusForm } from "@/components/follow-ups/followup-status-form";
import { formatInTimeZone } from "@/lib/timezone";
import type {
  FollowupMemberOption,
  FollowupRecommendation,
  FollowupTaskListItem,
} from "@/types/followup";

function TaskList({
  title,
  tasks,
  timeZone,
  emptyText,
  canDelete,
}: {
  title: string;
  tasks: FollowupTaskListItem[];
  timeZone: string;
  emptyText: string;
  canDelete: boolean;
}) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      {tasks.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">{emptyText}</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100">
          {tasks.map((task) => (
            <li className="py-3" key={task.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link
                    className="text-sm font-semibold text-slate-950 hover:text-[#1f4f8a]"
                    href={`/dashboard/follow-ups/${task.id}`}
                  >
                    {task.title}
                  </Link>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatInTimeZone(task.due_at, timeZone)} · {task.priority}{" "}
                    · {task.assignedLabel ?? "Unassigned"}
                    {task.overdue ? " · Overdue" : ""}
                  </p>
                </div>
                <FollowupStatusForm canDelete={canDelete} task={task} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LeadFollowupPanel({
  leadId,
  upcoming,
  overdue,
  completed,
  paused,
  recommendation,
  members,
  timeZone,
  canDelete,
  suggestedDueAtLocal,
  defaultDueAtLocal,
}: {
  leadId: string;
  upcoming: FollowupTaskListItem[];
  overdue: FollowupTaskListItem[];
  completed: FollowupTaskListItem[];
  paused: FollowupTaskListItem[];
  recommendation: FollowupRecommendation | null;
  members: FollowupMemberOption[];
  timeZone: string;
  canDelete: boolean;
  suggestedDueAtLocal: string | null;
  defaultDueAtLocal: string;
}) {
  const [recommendState, recommendAction, recommendPending] = useActionState(
    recommendFollowupAction,
    {},
  );
  const [scheduleState, scheduleAction, schedulePending] = useActionState(
    scheduleRecommendationAction,
    {},
  );

  return (
    <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[#1f4f8a]">
            Stay on top of replies
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-950">
            Follow-ups
          </h2>
        </div>
        <Link
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
          href="/dashboard/follow-ups"
        >
          View all follow-ups
        </Link>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <TaskList
          canDelete={canDelete}
          emptyText="No overdue follow-ups."
          tasks={overdue}
          timeZone={timeZone}
          title="Overdue"
        />
        <TaskList
          canDelete={canDelete}
          emptyText="No upcoming follow-ups."
          tasks={upcoming}
          timeZone={timeZone}
          title="Upcoming"
        />
      </div>
      <div className="mt-6">
        <TaskList
          canDelete={canDelete}
          emptyText="No completed follow-ups yet."
          tasks={completed}
          timeZone={timeZone}
          title="Completed history"
        />
      </div>
      <div className="mt-6">
        <TaskList
          canDelete={canDelete}
          emptyText="No paused follow-ups."
          tasks={paused}
          timeZone={timeZone}
          title="Paused after a lead reply"
        />
      </div>

      <div className="mt-6 border-t border-slate-200 pt-5">
        <h3 className="text-sm font-semibold text-slate-800">
          AI recommendation
        </h3>
        {recommendation ? (
          <div className="mt-3 rounded-xl bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-900">
              {recommendation.suggested_title}
            </p>
            <p className="mt-2 text-sm text-slate-700">
              {recommendation.reason}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Suggested{" "}
              {formatInTimeZone(
                recommendation.suggested_follow_up_at,
                timeZone,
              )}{" "}
              · {recommendation.priority} · human review required
            </p>
            {recommendation.status === "pending" && suggestedDueAtLocal && (
              <form
                action={scheduleAction}
                className="mt-4 grid gap-3 sm:grid-cols-2"
              >
                <input name="leadId" type="hidden" value={leadId} />
                <input
                  name="recommendationId"
                  type="hidden"
                  value={recommendation.id}
                />
                <label className="block text-sm font-medium text-slate-700">
                  Confirm due date and time
                  <input
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    defaultValue={suggestedDueAtLocal}
                    name="dueAtLocal"
                    required
                    type="datetime-local"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Assigned member
                  <select
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    name="assignedTo"
                  >
                    <option value="">Unassigned</option>
                    {members.map((member) => (
                      <option key={member.user_id} value={member.user_id}>
                        {member.full_name ??
                          member.email ??
                          "Organization member"}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="rounded-lg bg-[#1f4f8a] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2"
                  disabled={schedulePending}
                  type="submit"
                >
                  {schedulePending
                    ? "Scheduling..."
                    : "Schedule recommended follow-up"}
                </button>
              </form>
            )}
            {scheduleState.error && (
              <p className="mt-2 text-sm text-red-700">{scheduleState.error}</p>
            )}
            {scheduleState.success && (
              <p className="mt-2 text-sm text-emerald-700">
                {scheduleState.success}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-600">
            No recommendation yet. Generate one to review a suggested next step.
          </p>
        )}
        <form action={recommendAction} className="mt-3">
          <input name="leadId" type="hidden" value={leadId} />
          <button
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60"
            disabled={recommendPending}
            type="submit"
          >
            {recommendPending ? "Generating..." : "Generate recommendation"}
          </button>
        </form>
        {recommendState.error && (
          <p className="mt-2 text-sm text-red-700">{recommendState.error}</p>
        )}
        {recommendState.success && (
          <p className="mt-2 text-sm text-emerald-700">
            {recommendState.success}
          </p>
        )}
      </div>

      <div className="mt-6 border-t border-slate-200 pt-5">
        <h3 className="text-sm font-semibold text-slate-800">
          Create follow-up
        </h3>
        <div className="mt-3">
          <FollowupForm
            defaultDueAtLocal={defaultDueAtLocal}
            leadId={leadId}
            leads={[]}
            members={members}
            stayOnLead
            timeZone={timeZone}
          />
        </div>
      </div>
    </section>
  );
}
