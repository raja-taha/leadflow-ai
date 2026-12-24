"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { QualificationErrorCode } from "@/lib/supabase/database.types";
import type { QualificationState } from "@/types/qualification";
import { analyzeLeadAction } from "@/app/dashboard/leads/actions";

function failureMessage(code: QualificationErrorCode | null): string {
  switch (code) {
    case "rate_limited":
      return "The AI provider is busy. Retry in a little while.";
    case "timed_out":
      return "The analysis timed out. Retry when ready.";
    case "invalid_output":
      return "The analysis returned an unusable result. Retry the analysis.";
    case "interrupted":
      return "The previous analysis did not finish. Retry to continue.";
    case "persistence_error":
      return "The result could not be saved. Retry the analysis.";
    case "provider_error":
    default:
      return "The analysis could not be completed. Retry when ready.";
  }
}

function Signals({
  title,
  items,
  emptyText,
}: {
  title: string;
  items: string[];
  emptyText: string;
}) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-slate-800">{title}</h4>
      {items.length > 0 ? (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
          {items.map((item, index) => (
            <li key={`${index}-${item}`}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-500">{emptyText}</p>
      )}
    </div>
  );
}

export function QualificationPanel({
  leadId,
  initialQualification,
}: {
  leadId: string;
  initialQualification: QualificationState;
}) {
  const router = useRouter();
  const [actionState, formAction, isPending] = useActionState(
    analyzeLeadAction,
    {},
  );
  const actionQualification = actionState.qualification;
  const qualification =
    actionQualification?.status === "pending" &&
    initialQualification.status !== "pending"
      ? initialQualification
      : (actionQualification ?? initialQualification);
  const status = qualification.status;

  useEffect(() => {
    if (status !== "pending") {
      return;
    }

    const interval = window.setInterval(() => router.refresh(), 4000);
    return () => window.clearInterval(interval);
  }, [router, status]);

  const statusLabel =
    status === "not_started"
      ? "Not analyzed"
      : status[0].toUpperCase() + status.slice(1);
  const completedQualification =
    qualification.status === "completed" ? qualification : null;
  const result = completedQualification?.result;

  return (
    <section
      aria-labelledby="qualification-heading"
      className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#1f4f8a]">
            AI-assisted assessment
          </p>
          <h2
            className="mt-1 text-xl font-semibold text-slate-950"
            id="qualification-heading"
          >
            Lead qualification
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Evidence-based qualification score, not a conversion probability.
            Recommendations require human judgment.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            status === "completed"
              ? "bg-emerald-50 text-emerald-700"
              : status === "failed"
                ? "bg-red-50 text-red-700"
                : "bg-amber-50 text-amber-800"
          }`}
        >
          {statusLabel}
        </span>
      </div>

      {status === "pending" && (
        <p aria-live="polite" className="mt-5 text-sm text-slate-600">
          Analysis is in progress. This panel refreshes automatically.
        </p>
      )}

      {status === "failed" && (
        <p className="mt-5 text-sm text-red-700" role="status">
          {failureMessage(qualification.errorCode)}
        </p>
      )}

      {completedQualification && result && (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">
                Qualification score
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-950">
                {result.score}/100
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">Temperature</p>
              <span
                className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${
                  result.temperature === "hot"
                    ? "bg-orange-100 text-orange-800"
                    : result.temperature === "warm"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-sky-100 text-sky-800"
                }`}
              >
                {result.temperature}
              </span>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">Urgency</p>
              <p className="mt-1 text-sm font-semibold capitalize text-slate-900">
                {result.urgency}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">
                Budget signal
              </p>
              <p className="mt-1 text-sm font-semibold capitalize text-slate-900">
                {result.budget_signal}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 sm:col-span-2">
              <p className="text-xs font-medium text-slate-500">Fit</p>
              <p className="mt-1 text-sm font-semibold capitalize text-slate-900">
                {result.fit}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 sm:col-span-2">
              <p className="text-xs font-medium text-slate-500">Intent</p>
              <p className="mt-1 text-sm text-slate-800">{result.intent}</p>
            </div>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-800">Summary</h4>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                {result.summary}
              </p>
              <h4 className="mt-5 text-sm font-semibold text-slate-800">
                Recommended next action
              </h4>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                {result.recommended_action}
              </p>
            </div>
            <div className="space-y-5">
              <Signals
                emptyText="No clear positive evidence was identified."
                items={result.positive_signals}
                title="Positive signals"
              />
              <Signals
                emptyText="No specific concerns were identified."
                items={result.negative_signals}
                title="Negative signals"
              />
              <Signals
                emptyText="No additional details were identified as missing."
                items={result.missing_information}
                title="Missing information"
              />
            </div>
          </div>
          <div className="mt-5 border-t border-slate-200 pt-4">
            <h4 className="text-sm font-semibold text-slate-800">
              Evidence and reasoning
            </h4>
            <p className="mt-2 text-sm leading-6 text-slate-700">
              {result.reasoning}
            </p>
            <p className="mt-3 text-xs text-slate-500">
              Last analyzed{" "}
              <time dateTime={completedQualification.updatedAt}>
                {new Date(completedQualification.updatedAt).toISOString()}
              </time>
              {completedQualification.model
                ? ` · ${completedQualification.model}`
                : ""}
            </p>
          </div>
        </>
      )}

      {status !== "pending" && status !== "completed" && (
        <form action={formAction} className="mt-5">
          <input name="leadId" type="hidden" value={leadId} />
          {actionState.error && (
            <p
              aria-live="polite"
              className="mb-3 text-sm text-red-700"
              role="alert"
            >
              {actionState.error}
            </p>
          )}
          <button
            className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b] disabled:opacity-60"
            disabled={isPending}
            type="submit"
          >
            {isPending
              ? "Analyzing..."
              : status === "failed"
                ? "Retry analysis"
                : "Analyze lead"}
          </button>
        </form>
      )}
    </section>
  );
}
