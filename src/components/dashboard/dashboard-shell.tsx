import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import type { OrganizationContext } from "@/lib/security/organization-context";

export function DashboardShell({
  context,
  children,
}: {
  context: OrganizationContext;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[#f4f6f8] md:flex">
      <aside className="flex flex-col bg-[#102033] px-5 py-6 text-white md:min-h-screen md:w-72">
        <Link
          className="text-lg font-semibold tracking-tight"
          href="/dashboard"
        >
          LeadFlow <span className="text-sky-300">AI</span>
        </Link>
        <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-400">
          Agency workspace
        </p>
        <div className="mt-7 rounded-xl border border-white/10 bg-white/5 p-3">
          <p className="truncate text-sm font-semibold">
            {context.organizationName}
          </p>
          <p className="mt-1 text-xs capitalize text-slate-400">
            {context.role}
          </p>
          <Link
            className="mt-3 inline-block text-xs font-medium text-sky-300 hover:text-sky-200"
            href="/organizations/select"
          >
            Switch organization
          </Link>
        </div>
        <DashboardNav />
        <div className="mt-auto hidden border-t border-white/10 pt-4 md:block">
          <p className="truncate text-xs text-slate-400">
            {context.userEmail ?? "Signed-in user"}
          </p>
          <form action={logoutAction} className="mt-3">
            <button
              className="text-sm font-medium text-slate-200 hover:text-white"
              type="submit"
            >
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <section className="min-w-0 flex-1 px-5 py-8 sm:px-8 md:px-10">
        <div className="mb-6 flex items-center justify-between gap-4 md:hidden">
          <p className="truncate text-sm font-medium text-slate-700">
            {context.userEmail ?? context.organizationName}
          </p>
          <form action={logoutAction}>
            <button
              className="text-sm font-medium text-slate-700"
              type="submit"
            >
              Sign out
            </button>
          </form>
        </div>
        {children}
      </section>
    </main>
  );
}
