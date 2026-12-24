import type { EmailSendAttempt } from "@/types/gmail";

function statusLabel(status: EmailSendAttempt["status"]): string {
  if (status === "sent") {
    return "Sent";
  }
  if (status === "failed") {
    return "Failed";
  }
  if (status === "unknown") {
    return "Unknown — needs confirmation";
  }
  if (status === "sending" || status === "pending") {
    return "In progress";
  }
  return status;
}

function statusClass(status: EmailSendAttempt["status"]): string {
  if (status === "sent") {
    return "bg-emerald-50 text-emerald-700";
  }
  if (status === "failed") {
    return "bg-red-50 text-red-700";
  }
  if (status === "unknown") {
    return "bg-amber-50 text-amber-800";
  }
  return "bg-slate-100 text-slate-700";
}

export function EmailActivitySection({
  attempts,
}: {
  attempts: EmailSendAttempt[] | null;
}) {
  return (
    <section
      aria-labelledby="email-activity-heading"
      className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7"
    >
      <h2
        className="text-xl font-semibold text-slate-950"
        id="email-activity-heading"
      >
        Email activity
      </h2>
      <p className="mt-1 text-xs leading-5 text-slate-500">
        Outbound send attempts for this lead. Failed or unknown attempts are not
        shown as sent.
      </p>
      {attempts === null ? (
        <p className="mt-4 text-sm text-slate-600">
          Email activity is unavailable until the latest database migration is
          applied.
        </p>
      ) : attempts.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          No outbound emails have been sent for this lead.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {attempts.map((attempt) => (
            <li className="py-3" key={attempt.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {attempt.subject}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    To {attempt.recipient} · From {attempt.sender_email}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass(attempt.status)}`}
                >
                  {statusLabel(attempt.status)}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {new Date(attempt.created_at).toLocaleString()}
                {attempt.status === "sent" && attempt.provider_message_id
                  ? ` · Gmail ID ${attempt.provider_message_id}`
                  : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
