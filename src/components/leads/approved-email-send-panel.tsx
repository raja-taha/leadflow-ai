"use client";

import { useActionState, useState } from "react";
import {
  reconcileEmailSendAction,
  sendApprovedEmailAction,
} from "@/app/dashboard/leads/send-actions";
import type { EmailDraft } from "@/types/email-draft";
import type { EmailSendAttempt, GmailConnectionSummary } from "@/types/gmail";

export function ApprovedEmailSendPanel({
  draft,
  leadId,
  recipient,
  connection,
  latestAttempt,
}: {
  draft: EmailDraft;
  leadId: string;
  recipient: string;
  connection: GmailConnectionSummary;
  latestAttempt: EmailSendAttempt | null;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sendState, sendAction, sendPending] = useActionState(
    sendApprovedEmailAction,
    {},
  );
  const [reconcileState, reconcileAction, reconcilePending] = useActionState(
    reconcileEmailSendAction,
    {},
  );

  if (draft.status !== "approved" && draft.status !== "sent") {
    return null;
  }

  const attempt = sendState.attempt ?? reconcileState.attempt ?? latestAttempt;
  const unknown = attempt?.status === "unknown";
  const sending = sendPending || attempt?.status === "sending";
  const sent = draft.status === "sent" || attempt?.status === "sent";
  const canSend =
    draft.status === "approved" &&
    connection.connected &&
    !unknown &&
    !sent &&
    attempt?.status !== "sending" &&
    attempt?.status !== "pending";

  return (
    <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h3 className="text-sm font-semibold text-slate-900">
        Send approved email
      </h3>
      <p className="mt-1 text-xs leading-5 text-slate-500">
        Sending always requires an explicit confirmation. Approval, drafting,
        and follow-up scheduling never send email.
      </p>
      <dl className="mt-4 grid gap-3 text-sm">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Recipient
          </dt>
          <dd className="mt-1 text-slate-900">{recipient}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Subject
          </dt>
          <dd className="mt-1 text-slate-900">{draft.subject}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Body
          </dt>
          <dd className="mt-1 whitespace-pre-wrap text-slate-800">
            {draft.body}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Sending account
          </dt>
          <dd className="mt-1 text-slate-900">
            {connection.emailAddress ?? "No Gmail account connected"}
          </dd>
        </div>
      </dl>

      {sent && (
        <p className="mt-3 text-sm text-emerald-700" role="status">
          This email was sent
          {attempt?.provider_message_id
            ? ` · Gmail ID ${attempt.provider_message_id}`
            : ""}
          .
        </p>
      )}
      {attempt?.status === "failed" && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          Last send failed
          {attempt.error_message ? `: ${attempt.error_message}` : "."}
        </p>
      )}
      {unknown && (
        <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <p>
            The previous send result is unknown. Do not send this email again
            until you confirm whether Gmail delivered it.
          </p>
          <form action={reconcileAction} className="mt-3 flex flex-wrap gap-2">
            <input name="leadId" type="hidden" value={leadId} />
            <input name="attemptId" type="hidden" value={attempt.id} />
            <input name="confirmed" type="hidden" value="true" />
            <button
              className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
              disabled={reconcilePending}
              name="decision"
              type="submit"
              value="confirmed_sent"
            >
              I confirmed it was delivered
            </button>
            <button
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-60"
              disabled={reconcilePending}
              name="decision"
              type="submit"
              value="confirmed_not_sent"
            >
              I confirmed it was not delivered
            </button>
          </form>
        </div>
      )}
      {sending && !unknown && (
        <p className="mt-3 text-sm text-slate-700" role="status">
          Sending email...
        </p>
      )}
      {(sendState.error || reconcileState.error) && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          {sendState.error ?? reconcileState.error}
        </p>
      )}
      {(sendState.success || reconcileState.success) && (
        <p className="mt-3 text-sm text-emerald-700" role="status">
          {sendState.success ?? reconcileState.success}
        </p>
      )}

      {canSend && (
        <button
          className="mt-4 rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b]"
          onClick={() => setConfirmOpen(true)}
          type="button"
        >
          Send email
        </button>
      )}
      {!connection.connected && draft.status === "approved" && (
        <p className="mt-3 text-sm text-slate-600">
          Connect Gmail in Settings before sending this approved draft.
        </p>
      )}

      {confirmOpen && (
        <div
          aria-labelledby="send-confirm-heading"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          role="dialog"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <h4
              className="text-lg font-semibold text-slate-950"
              id="send-confirm-heading"
            >
              Confirm email send
            </h4>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              This will send the approved draft to {recipient} from{" "}
              {connection.emailAddress}. This cannot be undone from LeadFlow AI.
            </p>
            <form action={sendAction} className="mt-4 flex flex-wrap gap-2">
              <input name="leadId" type="hidden" value={leadId} />
              <input name="draftId" type="hidden" value={draft.id} />
              <input name="confirmed" type="hidden" value="true" />
              <button
                className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b] disabled:opacity-60"
                disabled={sendPending}
                type="submit"
              >
                {sendPending ? "Sending..." : "Confirm and send"}
              </button>
              <button
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
                onClick={() => setConfirmOpen(false)}
                type="button"
              >
                Cancel
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
