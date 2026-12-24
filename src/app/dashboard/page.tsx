import { getOrganizationContext } from "@/lib/security/organization-context";
import { getDashboardSummary } from "@/services/lead.service";
import { listMyNotifications } from "@/services/notification.service";
import { NotificationList } from "@/components/dashboard/notification-list";
import Link from "next/link";
import type { OrganizationNotification } from "@/types/followup";

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <article className="rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)]">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
        {value.toLocaleString()}
      </p>
    </article>
  );
}

export default async function DashboardPage() {
  const context = await getOrganizationContext();
  const summary = await getDashboardSummary();
  let notifications: OrganizationNotification[] = [];
  try {
    notifications = await listMyNotifications();
  } catch {
    notifications = [];
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#1f4f8a]">
            {context.organizationName}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
            Agency overview
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
            Signed in as {context.userEmail ?? "an authenticated user"} with the{" "}
            {context.role} role. Review pipeline health, then open a lead to
            qualify or assign follow-up.
          </p>
        </div>
        <Link
          className="inline-flex rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b]"
          href="/dashboard/leads/new"
        >
          Add lead
        </Link>
      </header>

      <section
        aria-label="Lead statistics"
        className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-5"
      >
        <StatCard label="Total leads" value={summary.stats.total_leads} />
        <StatCard label="New" value={summary.stats.new_leads} />
        <StatCard label="Qualified" value={summary.stats.qualified_leads} />
        <StatCard label="Converted" value={summary.stats.converted_leads} />
        <StatCard label="Hot" value={summary.stats.hot_leads} />
      </section>

      <section className="mt-8 rounded-2xl border border-[#e4e9ef] bg-white p-6 shadow-[0_10px_30px_rgba(16,32,51,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">
              Recent leads
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Latest inquiries for this organization.
            </p>
          </div>
          <Link
            className="text-sm font-medium text-[#1f4f8a] hover:text-[#173c6b]"
            href="/dashboard/leads"
          >
            View all leads
          </Link>
        </div>

        {summary.recentLeads.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
            <h3 className="text-base font-semibold text-slate-900">
              No leads yet
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
              Add the first inquiry to start tracking status, assignment, and AI
              qualification for this workspace.
            </p>
            <Link
              className="mt-5 inline-flex rounded-lg bg-[#1f4f8a] px-4 py-2 text-sm font-semibold text-white"
              href="/dashboard/leads/new"
            >
              Add your first lead
            </Link>
          </div>
        ) : (
          <ul className="mt-5 divide-y divide-slate-100">
            {summary.recentLeads.map((lead) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-4"
                key={lead.id}
              >
                <div>
                  <Link
                    className="font-semibold text-slate-950 hover:text-[#1f4f8a]"
                    href={`/dashboard/leads/${lead.id}`}
                  >
                    {lead.name}
                  </Link>
                  <p className="mt-1 text-sm text-slate-500">
                    {lead.company ?? lead.email}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-medium capitalize">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                    {lead.status}
                  </span>
                  <span className="rounded-full bg-sky-50 px-2.5 py-1 text-sky-800">
                    {lead.temperature}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="mt-8">
        <NotificationList notifications={notifications} />
      </div>
    </div>
  );
}
