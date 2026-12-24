import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import type { OrganizationContext } from "@/lib/security/organization-context";

export function DashboardShell({
  context,
  children,
}: {
  context: OrganizationContext;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen md:flex">
      <aside className="flex flex-col border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-64 md:border-b-0 md:border-r">
        <Link
          className="text-lg font-bold tracking-tight text-slate-900"
          href="/dashboard"
        >
          LeadFlow <span className="text-indigo-600">AI</span>
        </Link>
        <div className="mt-7 rounded-lg bg-slate-50 p-3">
          <p className="truncate text-sm font-semibold text-slate-900">
            {context.organizationName}
          </p>
          <p className="mt-1 text-xs capitalize text-slate-500">
            {context.role}
          </p>
          <Link
            className="mt-2 inline-block text-xs font-medium text-indigo-700"
            href="/organizations/select"
          >
            Switch organization
          </Link>
        </div>
        <nav
          aria-label="Main navigation"
          className="mt-5 flex gap-2 md:flex-col"
        >
          <Link
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            href="/dashboard"
          >
            Overview
          </Link>
          <Link
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            href="/dashboard/leads"
          >
            Leads
          </Link>
        </nav>
        <div className="mt-auto hidden border-t border-slate-200 pt-4 md:block">
          <p className="truncate text-xs text-slate-600">
            {context.userEmail ?? "Signed-in user"}
          </p>
          <form action={logoutAction} className="mt-3">
            <button
              className="text-sm font-medium text-slate-700 hover:text-red-700"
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
