"use client";

import { useActionState } from "react";
import {
  disconnectGmailAction,
  syncGmailSettingsAction,
} from "@/app/dashboard/settings/gmail-actions";
import type { GmailConnectionSummary } from "@/types/gmail";

function statusLabel(status: GmailConnectionSummary["status"]): string {
  if (status === "connected") {
    return "Connected";
  }
  if (status === "revoked") {
    return "Access revoked";
  }
  if (status === "error") {
    return "Connection error";
  }
  if (status === "unconfigured") {
    return "Not configured";
  }
  if (status === "unavailable") {
    return "Unavailable";
  }
  return "Not connected";
}

export function GmailConnectionPanel({
  connection,
  notice,
}: {
  connection: GmailConnectionSummary;
  notice?: string | null;
}) {
  const [state, formAction, isPending] = useActionState(
    disconnectGmailAction,
    {},
  );
  const [syncState, syncAction, syncPending] = useActionState(
    syncGmailSettingsAction,
    {},
  );

  return (
    <div className="mt-4 space-y-4">
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Status
          </dt>
          <dd className="mt-1 text-sm text-slate-900">
            {statusLabel(connection.status)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Connected Gmail address
          </dt>
          <dd className="mt-1 text-sm text-slate-900">
            {connection.emailAddress ?? "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Required permissions
          </dt>
          <dd className="mt-1 text-sm text-slate-900">
            {connection.needsReauthorization
              ? "Reconnect required for inbox sync"
              : connection.connected
                ? "Send and read access granted"
                : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Last successful synchronization
          </dt>
          <dd className="mt-1 text-sm text-slate-900">
            {connection.lastSyncAt
              ? new Date(connection.lastSyncAt).toLocaleString()
              : "—"}
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Last synchronization error
          </dt>
          <dd className="mt-1 text-sm text-slate-900">
            {connection.lastSyncError ?? "—"}
          </dd>
        </div>
      </dl>
      {connection.needsReauthorization && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
          This Gmail connection can still send approved drafts, but inbound
          synchronization needs the read permission. Reconnect Gmail to grant
          it. The current connection stays in place until reauthorization
          succeeds.
        </p>
      )}

      {notice && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {notice}
        </p>
      )}
      {connection.status === "unconfigured" && (
        <p className="text-sm text-slate-600">
          Gmail sending is unavailable until Google OAuth environment variables
          are configured.
        </p>
      )}
      {connection.status === "unavailable" && (
        <p className="text-sm text-slate-600">
          Gmail connection details are unavailable until the latest database
          migration is applied.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {connection.status !== "connected" &&
          connection.status !== "unconfigured" &&
          connection.status !== "unavailable" && (
            <a
              className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b]"
              href="/api/gmail/connect"
            >
              Connect Gmail
            </a>
          )}
        {connection.needsReauthorization && (
          <a
            className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b]"
            href="/api/gmail/connect"
          >
            Reauthorize Gmail
          </a>
        )}
        {connection.status === "connected" &&
          !connection.needsReauthorization && (
            <form action={syncAction}>
              <button
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-60"
                disabled={syncPending}
                type="submit"
              >
                {syncPending ? "Synchronizing..." : "Sync Gmail"}
              </button>
            </form>
          )}
        {connection.status === "connected" && (
          <form action={formAction}>
            <button
              className="rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
              disabled={isPending}
              type="submit"
            >
              {isPending ? "Disconnecting..." : "Disconnect Gmail"}
            </button>
          </form>
        )}
      </div>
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
      {syncState.error && (
        <p className="text-sm text-red-700" role="alert">
          {syncState.error}
        </p>
      )}
      {syncState.success && (
        <p className="text-sm text-emerald-700" role="status">
          {syncState.success}
        </p>
      )}
    </div>
  );
}
