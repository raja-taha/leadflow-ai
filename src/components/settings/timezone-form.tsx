"use client";

import { useActionState } from "react";
import { updateTimezoneAction } from "@/app/dashboard/follow-ups/actions";

const zones = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Karachi",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Australia/Sydney",
];

export function TimezoneForm({
  timeZone,
  canEdit,
}: {
  timeZone: string;
  canEdit: boolean;
}) {
  const [state, formAction, isPending] = useActionState(
    updateTimezoneAction,
    {},
  );

  return (
    <form action={formAction} className="mt-4 space-y-3">
      <label className="block text-sm font-medium text-slate-700">
        Organization timezone
        <select
          className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 disabled:bg-slate-50"
          defaultValue={timeZone}
          disabled={!canEdit}
          name="timezone"
        >
          {zones.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-slate-500">
        Default is UTC until an owner or admin chooses another timezone. Due
        times are stored in UTC.
      </p>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state.success && (
        <p className="text-sm text-emerald-700">{state.success}</p>
      )}
      {canEdit && (
        <button
          className="rounded-lg bg-[#1f4f8a] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          disabled={isPending}
          type="submit"
        >
          {isPending ? "Saving..." : "Save timezone"}
        </button>
      )}
    </form>
  );
}
