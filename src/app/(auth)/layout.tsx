import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f4f6f8] lg:grid lg:grid-cols-[minmax(280px,420px)_1fr]">
      <aside className="hidden bg-[#102033] px-10 py-12 text-white lg:flex lg:flex-col">
        <Link className="text-lg font-semibold tracking-tight" href="/">
          LeadFlow <span className="text-sky-300">AI</span>
        </Link>
        <div className="mt-auto max-w-sm">
          <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
            For growing agencies
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight">
            Capture, qualify, and follow up with every inbound lead.
          </h2>
          <p className="mt-4 text-sm leading-6 text-slate-300">
            Keep organization data isolated, review AI recommendations, and
            decide the next action with your team.
          </p>
        </div>
      </aside>
      <section className="flex min-h-screen flex-col items-center justify-center px-5 py-10">
        <Link
          className="mb-6 text-lg font-semibold tracking-tight text-slate-900 lg:hidden"
          href="/"
        >
          LeadFlow <span className="text-[#1f4f8a]">AI</span>
        </Link>
        {children}
      </section>
    </main>
  );
}
