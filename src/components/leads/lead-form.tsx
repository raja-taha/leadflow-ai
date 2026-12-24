"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { Lead } from "@/types/lead";
import type { LeadMemberOption } from "@/types/lead";

type LeadAction = (
  previousState: { error?: string },
  formData: FormData,
) => Promise<{ error?: string }>;

const statuses = ["new", "contacted", "qualified", "converted", "lost"];
const temperatures = ["hot", "warm", "cold"];

function TextField({
  id,
  label,
  defaultValue,
  type = "text",
  required = false,
}: {
  id: string;
  label: string;
  defaultValue?: string | null;
  type?: "text" | "email";
  required?: boolean;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700" htmlFor={id}>
      {label}
      <input
        className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]"
        defaultValue={defaultValue ?? ""}
        id={id}
        maxLength={id === "message" ? 10000 : undefined}
        name={id}
        required={required}
        type={type}
      />
    </label>
  );
}

export function LeadForm({
  action,
  lead,
  members,
}: {
  action: LeadAction;
  lead: Lead | null;
  members: LeadMemberOption[];
}) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form
      action={formAction}
      className="space-y-5 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7"
    >
      {lead && <input name="leadId" type="hidden" value={lead.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField defaultValue={lead?.name} id="name" label="Name" required />
        <TextField
          defaultValue={lead?.email}
          id="email"
          label="Email"
          required
          type="email"
        />
        <TextField defaultValue={lead?.phone} id="phone" label="Phone" />
        <TextField defaultValue={lead?.company} id="company" label="Company" />
        <TextField defaultValue={lead?.source} id="source" label="Source" />
        <label
          className="block text-sm font-medium text-slate-700"
          htmlFor="assigned_to"
        >
          Assigned member
          <select
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5"
            defaultValue={lead?.assigned_to ?? ""}
            id="assigned_to"
            name="assigned_to"
          >
            <option value="">Unassigned</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.full_name ?? member.email ?? member.user_id.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>
        <label
          className="block text-sm font-medium text-slate-700"
          htmlFor="status"
        >
          Status
          <select
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 capitalize"
            defaultValue={lead?.status ?? "new"}
            id="status"
            name="status"
          >
            {statuses.map((status) => (
              <option className="capitalize" key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
        <label
          className="block text-sm font-medium text-slate-700"
          htmlFor="temperature"
        >
          Temperature
          <select
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 capitalize"
            defaultValue={lead?.temperature ?? "warm"}
            id="temperature"
            name="temperature"
          >
            {temperatures.map((temperature) => (
              <option
                className="capitalize"
                key={temperature}
                value={temperature}
              >
                {temperature}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label
        className="block text-sm font-medium text-slate-700"
        htmlFor="message"
      >
        Original inquiry
        <textarea
          className="mt-1.5 block min-h-32 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]"
          defaultValue={lead?.message ?? ""}
          id="message"
          maxLength={10000}
          name="message"
          rows={5}
        />
      </label>
      {state.error && (
        <p aria-live="polite" className="text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b] disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? "Saving..." : lead ? "Save changes" : "Create lead"}
        </button>
        <Link
          className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          href={lead ? `/dashboard/leads/${lead.id}` : "/dashboard/leads"}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
