"use client";

import { useEffect } from "react";

export default function FollowupsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Follow-up page failed to load", { digest: error.digest });
  }, [error]);

  return (
    <section className="mx-auto max-w-3xl rounded-2xl border border-red-200 bg-white p-6">
      <h1 className="text-lg font-semibold text-slate-900">
        Follow-ups could not be loaded
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        Apply the latest database migration if this workspace has not been
        updated yet, then retry.
      </p>
      <button
        className="mt-4 rounded-lg bg-[#1f4f8a] px-4 py-2 text-sm font-semibold text-white"
        onClick={reset}
        type="button"
      >
        Retry
      </button>
    </section>
  );
}
