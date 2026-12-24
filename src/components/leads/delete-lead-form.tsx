"use client";

import { useActionState } from "react";
import Link from "next/link";

type DeleteLeadAction = (
  previousState: { error?: string },
  formData: FormData,
) => Promise<{ error?: string }>;

export function DeleteLeadForm({
  action,
  leadId,
}: {
  action: DeleteLeadAction;
  leadId: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="mt-6">
      <input name="leadId" type="hidden" value={leadId} />
      {state.error && (
        <p
          aria-live="polite"
          className="mb-4 text-sm text-red-700"
          role="alert"
        >
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? "Deleting..." : "Confirm delete"}
        </button>
        <Link
          className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          href={`/dashboard/leads/${leadId}`}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
