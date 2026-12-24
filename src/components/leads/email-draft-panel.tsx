"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { emailDraftWorkflowAction } from "@/app/dashboard/leads/draft-actions";
import { ApprovedEmailSendPanel } from "@/components/leads/approved-email-send-panel";
import type {
  EmailDraftObjective,
  EmailDraftTone,
} from "@/lib/supabase/database.types";
import type { EmailDraft } from "@/types/email-draft";
import type { EmailSendAttempt, GmailConnectionSummary } from "@/types/gmail";
import {
  emailDraftObjectives,
  emailDraftTones,
} from "@/services/email-draft.validation";

const toneLabels: Record<(typeof emailDraftTones)[number], string> = {
  professional: "Professional",
  friendly: "Friendly",
  conversational: "Conversational",
  persuasive: "Persuasive",
  formal: "Formal",
};

const objectiveLabels: Record<(typeof emailDraftObjectives)[number], string> = {
  answer_inquiry: "Answer an inquiry",
  request_missing_information: "Request missing information",
  schedule_discovery_call: "Schedule a discovery call",
  initial_project_discussion: "Provide an initial project discussion",
  follow_up: "Follow up on an inquiry",
};

function statusClass(status: EmailDraft["status"]): string {
  if (status === "approved") {
    return "bg-emerald-50 text-emerald-700";
  }
  if (status === "rejected") {
    return "bg-red-50 text-red-700";
  }
  if (status === "sent") {
    return "bg-slate-100 text-slate-700";
  }
  return "bg-amber-50 text-amber-800";
}

function DraftEditor({
  defaultTone,
  formAction,
  isPending,
  leadId,
  selected,
}: {
  defaultTone: EmailDraftTone;
  formAction: (formData: FormData) => void;
  isPending: boolean;
  leadId: string;
  selected: EmailDraft | null;
}) {
  const [subject, setSubject] = useState(selected?.subject ?? "");
  const [body, setBody] = useState(selected?.body ?? "");
  const [tone, setTone] = useState<EmailDraftTone>(
    selected?.tone ?? defaultTone,
  );
  const [objective, setObjective] = useState<EmailDraftObjective>(
    selected?.objective ?? "answer_inquiry",
  );

  return (
    <form action={formAction} className="mt-5 space-y-4">
      <input name="leadId" type="hidden" value={leadId} />
      {selected && <input name="draftId" type="hidden" value={selected.id} />}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Email tone
          <select
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]"
            name="tone"
            onChange={(event) => setTone(event.target.value as EmailDraftTone)}
            value={tone}
          >
            {emailDraftTones.map((value) => (
              <option key={value} value={value}>
                {toneLabels[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Response objective
          <select
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]"
            name="objective"
            onChange={(event) =>
              setObjective(event.target.value as EmailDraftObjective)
            }
            value={objective}
          >
            {emailDraftObjectives.map((value) => (
              <option key={value} value={value}>
                {objectiveLabels[value]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block text-sm font-medium text-slate-700">
        Subject
        <input
          className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]"
          maxLength={998}
          name="subject"
          onChange={(event) => setSubject(event.target.value)}
          value={subject}
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Email body
        <textarea
          className="mt-1.5 block min-h-56 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]"
          maxLength={20000}
          name="body"
          onChange={(event) => setBody(event.target.value)}
          value={body}
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <button
          className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b] disabled:opacity-60"
          disabled={isPending}
          name="intent"
          type="submit"
          value="generate"
        >
          {isPending ? "Working..." : "Generate response"}
        </button>
        <button
          className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          disabled={isPending || !selected}
          name="intent"
          type="submit"
          value="regenerate"
        >
          Regenerate
        </button>
        <button
          className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          disabled={isPending || !selected}
          name="intent"
          type="submit"
          value="save"
        >
          Save draft
        </button>
        <button
          className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          disabled={isPending || !selected || selected.status === "rejected"}
          name="intent"
          type="submit"
          value="approve"
        >
          Approve
        </button>
        <button
          className="rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
          disabled={isPending || !selected}
          name="intent"
          type="submit"
          value="reject"
        >
          Reject
        </button>
      </div>
    </form>
  );
}

export function EmailDraftPanel({
  leadId,
  initialDrafts,
  defaultTone,
  profileIncomplete,
  recipient,
  gmailConnection,
  sendAttempts,
}: {
  leadId: string;
  initialDrafts: EmailDraft[];
  defaultTone: EmailDraftTone;
  profileIncomplete: boolean;
  recipient: string;
  gmailConnection: GmailConnectionSummary;
  sendAttempts: EmailSendAttempt[];
}) {
  const [actionState, formAction, isPending] = useActionState(
    emailDraftWorkflowAction,
    { drafts: initialDrafts, activeDraftId: initialDrafts[0]?.id },
  );
  const drafts = actionState.drafts ?? initialDrafts;
  const [manualId, setManualId] = useState<string | null>(null);
  const [seenSuccess, setSeenSuccess] = useState(actionState.success);
  if (actionState.success !== seenSuccess) {
    setSeenSuccess(actionState.success);
    setManualId(null);
  }

  const selectedId =
    manualId ?? actionState.activeDraftId ?? drafts[0]?.id ?? "";
  const selected = useMemo(
    () => drafts.find((draft) => draft.id === selectedId) ?? drafts[0] ?? null,
    [drafts, selectedId],
  );

  return (
    <section
      aria-labelledby="email-draft-heading"
      className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#1f4f8a]">
            Human-reviewed reply
          </p>
          <h2
            className="mt-1 text-xl font-semibold text-slate-950"
            id="email-draft-heading"
          >
            Email response draft
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
            Drafts stay in this workspace until a member approves or rejects
            them. Approval does not send email. Sending requires a separate
            confirmation.
          </p>
        </div>
        {selected && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${statusClass(selected.status)}`}
          >
            {selected.status}
          </span>
        )}
      </div>

      {profileIncomplete && (
        <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Agency profile details are incomplete.{" "}
          <Link className="font-semibold underline" href="/dashboard/settings">
            Add business information
          </Link>{" "}
          so replies stay specific without invented claims.
        </p>
      )}

      <DraftEditor
        defaultTone={defaultTone}
        formAction={formAction}
        isPending={isPending}
        key={`${selected?.id ?? "new"}:${selected?.updated_at ?? "empty"}`}
        leadId={leadId}
        selected={selected}
      />

      {actionState.error && (
        <p
          aria-live="polite"
          className="mt-3 text-sm text-red-700"
          role="alert"
        >
          {actionState.error}
        </p>
      )}
      {actionState.success && (
        <p
          aria-live="polite"
          className="mt-3 text-sm text-emerald-700"
          role="status"
        >
          {actionState.success}
        </p>
      )}

      {selected &&
        (selected.status === "approved" || selected.status === "sent") && (
          <ApprovedEmailSendPanel
            connection={gmailConnection}
            draft={selected}
            latestAttempt={
              sendAttempts.find(
                (attempt) => attempt.email_draft_id === selected.id,
              ) ?? null
            }
            leadId={leadId}
            recipient={recipient}
          />
        )}

      {selected && (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              Personalization notes
            </h3>
            {selected.personalization_notes.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">
                No personalization notes were recorded.
              </p>
            ) : (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {selected.personalization_notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              Missing information warnings
            </h3>
            {selected.missing_information_warnings.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">
                No missing-information warnings were recorded.
              </p>
            ) : (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {selected.missing_information_warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="mt-6 border-t border-slate-200 pt-4">
        <h3 className="text-sm font-semibold text-slate-800">
          Previous drafts
        </h3>
        {drafts.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            No drafts yet. Generate a response to start the review workflow.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {drafts.map((draft) => (
              <li key={draft.id}>
                <button
                  className={`flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left ${
                    selected?.id === draft.id
                      ? "text-[#1f4f8a]"
                      : "text-slate-800"
                  }`}
                  onClick={() => setManualId(draft.id)}
                  type="button"
                >
                  <span className="text-sm font-medium">{draft.subject}</span>
                  <span className="text-xs capitalize text-slate-500">
                    {draft.status} ·{" "}
                    {new Date(draft.created_at).toLocaleString()}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
