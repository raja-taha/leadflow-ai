"use client";

import { useActionState } from "react";
import {
  associateInboundEmailAction,
  syncGmailInboxAction,
} from "@/app/dashboard/leads/inbound-actions";
import type { EmailSendAttempt, InboundEmail } from "@/types/gmail";

function previewBody(body: string, max = 280): string {
  const compact = body.replace(/\s+/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max)}…` : compact;
}

export function InboundEmailSection({
  leadId,
  leadEmail,
  hasReplied,
  lastInboundAt,
  inboundEmails,
  unmatchedEmails,
  sendAttempts,
}: {
  leadId: string;
  leadEmail: string;
  hasReplied: boolean;
  lastInboundAt: string | null;
  inboundEmails: InboundEmail[] | null;
  unmatchedEmails: InboundEmail[] | null;
  sendAttempts: EmailSendAttempt[];
}) {
  const [syncState, syncAction, syncPending] = useActionState(
    syncGmailInboxAction,
    {},
  );
  const [matchState, matchAction, matchPending] = useActionState(
    associateInboundEmailAction,
    {},
  );
  const reviewable = unmatchedEmails ?? [];

  return (
    <section
      aria-labelledby="inbound-email-heading"
      className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            className="text-xl font-semibold text-slate-950"
            id="inbound-email-heading"
          >
            Inbound email
          </h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Reply status:{" "}
            {hasReplied ? "Lead replied" : "No confirmed reply yet"}
            {lastInboundAt
              ? ` · Last inbound ${new Date(lastInboundAt).toLocaleString()}`
              : ""}
          </p>
        </div>
        <form action={syncAction}>
          <input name="leadId" type="hidden" value={leadId} />
          <button
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60"
            disabled={syncPending}
            type="submit"
          >
            {syncPending ? "Synchronizing..." : "Sync Gmail"}
          </button>
        </form>
      </div>

      {syncState.error && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          {syncState.error}
        </p>
      )}
      {syncState.success && (
        <p className="mt-3 text-sm text-emerald-700" role="status">
          {syncState.success}
        </p>
      )}

      {inboundEmails === null ? (
        <p className="mt-4 text-sm text-slate-600">
          Inbound email history is unavailable until the latest database
          migration is applied.
        </p>
      ) : inboundEmails.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          No matched inbound emails for this lead yet.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {inboundEmails.map((email) => {
            const outbound = sendAttempts.find(
              (attempt) => attempt.id === email.associated_send_attempt_id,
            );
            return (
              <li className="py-3" key={email.id}>
                <p className="text-sm font-medium text-slate-900">
                  {email.subject || "(No subject)"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  From {email.sender_email} ·{" "}
                  {new Date(email.message_timestamp).toLocaleString()} ·{" "}
                  {email.processing_status}
                </p>
                <p className="mt-2 text-sm text-slate-700">
                  {previewBody(email.body_text) || "No plain-text preview."}
                </p>
                {outbound && (
                  <p className="mt-2 text-xs text-slate-500">
                    Matched outbound: {outbound.subject}
                    {outbound.provider_message_id
                      ? ` · Gmail ID ${outbound.provider_message_id}`
                      : ""}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {reviewable.length > 0 && (
        <div className="mt-5 border-t border-slate-200 pt-4">
          <h3 className="text-sm font-semibold text-slate-800">
            Unmatched messages for review
          </h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Associate a message only when it belongs to this lead. Current lead
            email: {leadEmail}.
          </p>
          <ul className="mt-3 space-y-3">
            {reviewable.map((email) => (
              <li key={email.id} className="rounded-lg bg-slate-50 p-3">
                <p className="text-sm font-medium text-slate-900">
                  {email.subject || "(No subject)"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  From {email.sender_email} ·{" "}
                  {new Date(email.message_timestamp).toLocaleString()}
                </p>
                <p className="mt-2 text-sm text-slate-700">
                  {previewBody(email.body_text) || "No plain-text preview."}
                </p>
                <form action={matchAction} className="mt-3">
                  <input name="leadId" type="hidden" value={leadId} />
                  <input name="inboundEmailId" type="hidden" value={email.id} />
                  <button
                    className="rounded-lg bg-[#1f4f8a] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                    disabled={matchPending}
                    type="submit"
                  >
                    Associate with this lead
                  </button>
                </form>
              </li>
            ))}
          </ul>
          {matchState.error && (
            <p className="mt-2 text-sm text-red-700" role="alert">
              {matchState.error}
            </p>
          )}
          {matchState.success && (
            <p className="mt-2 text-sm text-emerald-700" role="status">
              {matchState.success}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
