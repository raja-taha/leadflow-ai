import Link from "next/link";
import type { LeadOverview } from "@/types/lead";
import type { LeadListQuery } from "@/types/lead";

function listHref(query: LeadListQuery, page: number): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status) params.set("status", query.status);
  if (query.temperature) params.set("temperature", query.temperature);
  if (query.assignee) params.set("assignee", query.assignee);
  if (query.sortBy !== "created_at") params.set("sortBy", query.sortBy);
  if (query.direction !== "desc") params.set("direction", query.direction);
  if (page > 1) params.set("page", String(page));

  const search = params.toString();
  return search ? `/dashboard/leads?${search}` : "/dashboard/leads";
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <article className="rounded-2xl border border-[#e4e9ef] bg-white p-4 shadow-[0_10px_30px_rgba(16,32,51,0.04)]">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
        {value.toLocaleString()}
      </p>
    </article>
  );
}

function statusTone(status: string): string {
  switch (status) {
    case "qualified":
      return "bg-emerald-50 text-emerald-800";
    case "converted":
      return "bg-sky-50 text-sky-800";
    case "lost":
      return "bg-slate-100 text-slate-600";
    case "contacted":
      return "bg-amber-50 text-amber-800";
    default:
      return "bg-[#eef3f9] text-[#1f4f8a]";
  }
}

function temperatureTone(temperature: string): string {
  if (temperature === "hot") return "bg-orange-50 text-orange-800";
  if (temperature === "cold") return "bg-slate-100 text-slate-600";
  return "bg-amber-50 text-amber-800";
}

const fieldClass =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]";

export function LeadList({
  overview,
  query,
}: {
  overview: LeadOverview;
  query: LeadListQuery;
}) {
  const totalPages = Math.max(
    1,
    Math.ceil(overview.totalCount / overview.pageSize),
  );
  const hasFilters = Boolean(
    query.q || query.status || query.temperature || query.assignee,
  );

  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#1f4f8a]">
            Organization pipeline
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
            Leads
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Search, qualify, and organize inbound work for this workspace.
          </p>
        </div>
        <Link
          className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b]"
          href="/dashboard/leads/new"
        >
          Add lead
        </Link>
      </header>

      <section
        aria-label="Lead statistics"
        className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        <StatCard label="Total leads" value={overview.stats.total_leads} />
        <StatCard label="New" value={overview.stats.new_leads} />
        <StatCard label="Qualified" value={overview.stats.qualified_leads} />
        <StatCard label="Converted" value={overview.stats.converted_leads} />
        <StatCard label="Hot" value={overview.stats.hot_leads} />
      </section>

      <form
        action="/dashboard/leads"
        className="mt-6 grid gap-3 rounded-2xl border border-[#e4e9ef] bg-white p-4 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:grid-cols-2 lg:grid-cols-4"
        method="get"
      >
        <label className="text-sm font-medium text-slate-700" htmlFor="q">
          Search
          <input
            className={fieldClass}
            defaultValue={query.q}
            id="q"
            maxLength={100}
            name="q"
            placeholder="Name, company, email, source"
            type="search"
          />
        </label>
        <label className="text-sm font-medium text-slate-700" htmlFor="status">
          Status
          <select
            className={`${fieldClass} capitalize`}
            defaultValue={query.status ?? ""}
            id="status"
            name="status"
          >
            <option value="">All statuses</option>
            {["new", "contacted", "qualified", "converted", "lost"].map(
              (status) => (
                <option className="capitalize" key={status} value={status}>
                  {status}
                </option>
              ),
            )}
          </select>
        </label>
        <label
          className="text-sm font-medium text-slate-700"
          htmlFor="temperature"
        >
          Temperature
          <select
            className={`${fieldClass} capitalize`}
            defaultValue={query.temperature ?? ""}
            id="temperature"
            name="temperature"
          >
            <option value="">All temperatures</option>
            {["hot", "warm", "cold"].map((temperature) => (
              <option
                className="capitalize"
                key={temperature}
                value={temperature}
              >
                {temperature}
              </option>
            ))}
          </select>
        </label>
        <label
          className="text-sm font-medium text-slate-700"
          htmlFor="assignee"
        >
          Assignment
          <select
            className={fieldClass}
            defaultValue={query.assignee ?? ""}
            id="assignee"
            name="assignee"
          >
            <option value="">All assignments</option>
            <option value="unassigned">Unassigned</option>
            {overview.members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.full_name ?? member.email ?? member.user_id.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700" htmlFor="sortBy">
          Sort by
          <select
            className={fieldClass}
            defaultValue={query.sortBy}
            id="sortBy"
            name="sortBy"
          >
            <option value="created_at">Created date</option>
            <option value="name">Name</option>
            <option value="company">Company</option>
            <option value="status">Status</option>
            <option value="temperature">Temperature</option>
          </select>
        </label>
        <label
          className="text-sm font-medium text-slate-700"
          htmlFor="direction"
        >
          Direction
          <select
            className={fieldClass}
            defaultValue={query.direction}
            id="direction"
            name="direction"
          >
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </label>
        <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-4">
          <button
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            type="submit"
          >
            Apply filters
          </button>
          {hasFilters && (
            <Link
              className="px-2 py-2 text-sm font-medium text-[#1f4f8a]"
              href="/dashboard/leads"
            >
              Clear filters
            </Link>
          )}
        </div>
      </form>

      <section className="mt-6 overflow-hidden rounded-2xl border border-[#e4e9ef] bg-white shadow-[0_10px_30px_rgba(16,32,51,0.04)]">
        {overview.leads.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <h2 className="text-lg font-semibold text-slate-900">
              {overview.totalCount === 0 && !hasFilters
                ? "No leads yet"
                : overview.totalCount === 0
                  ? "No leads match these filters"
                  : "No leads on this page"}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
              {overview.totalCount === 0 && !hasFilters
                ? "Add a lead to start organizing your agency's pipeline."
                : overview.totalCount === 0
                  ? "Try changing or clearing the search and filters."
                  : "The requested page is outside the current result range."}
            </p>
            <div className="mt-5 flex justify-center gap-3">
              {overview.totalCount === 0 && !hasFilters ? (
                <Link
                  className="rounded-lg bg-[#1f4f8a] px-4 py-2 text-sm font-semibold text-white"
                  href="/dashboard/leads/new"
                >
                  Add your first lead
                </Link>
              ) : hasFilters ? (
                <Link
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                  href="/dashboard/leads"
                >
                  Clear filters
                </Link>
              ) : (
                <Link
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                  href={listHref(query, totalPages)}
                >
                  Go to last page
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[1050px] divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Lead
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Company
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Email
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Source
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Status
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Temperature
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Assigned member
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Created
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.leads.map((lead) => {
                  const member = overview.members.find(
                    (option) => option.user_id === lead.assigned_to,
                  );
                  return (
                    <tr className="text-slate-700" key={lead.id}>
                      <td className="px-4 py-3">
                        <Link
                          className="font-semibold text-slate-900 hover:text-[#1f4f8a]"
                          href={`/dashboard/leads/${lead.id}`}
                        >
                          {lead.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">{lead.company ?? "—"}</td>
                      <td className="px-4 py-3">{lead.email}</td>
                      <td className="px-4 py-3">{lead.source ?? "—"}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusTone(lead.status)}`}
                        >
                          {lead.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${temperatureTone(lead.temperature)}`}
                        >
                          {lead.temperature}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {member?.full_name ??
                          member?.email ??
                          (lead.assigned_to ? "Member" : "Unassigned")}
                      </td>
                      <td className="px-4 py-3">
                        <time dateTime={lead.created_at}>
                          {new Date(lead.created_at).toLocaleDateString()}
                        </time>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-3">
                          <Link
                            className="font-medium text-[#1f4f8a] hover:text-[#173c6b]"
                            href={`/dashboard/leads/${lead.id}`}
                          >
                            View
                          </Link>
                          <Link
                            className="font-medium text-slate-700 hover:text-slate-950"
                            href={`/dashboard/leads/${lead.id}/edit`}
                          >
                            Edit
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {overview.totalCount > 0 && (
          <nav
            aria-label="Lead result pages"
            className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3"
          >
            <p className="text-sm text-slate-600">
              {overview.totalCount.toLocaleString()} matching leads · Page{" "}
              {query.page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <Link
                aria-disabled={query.page <= 1}
                className={`rounded-lg border px-3 py-1.5 text-sm ${
                  query.page <= 1
                    ? "pointer-events-none border-slate-200 text-slate-400"
                    : "border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
                href={listHref(query, Math.max(1, query.page - 1))}
                tabIndex={query.page <= 1 ? -1 : undefined}
              >
                Previous
              </Link>
              <Link
                aria-disabled={query.page >= totalPages}
                className={`rounded-lg border px-3 py-1.5 text-sm ${
                  query.page >= totalPages
                    ? "pointer-events-none border-slate-200 text-slate-400"
                    : "border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
                href={listHref(query, Math.min(totalPages, query.page + 1))}
                tabIndex={query.page >= totalPages ? -1 : undefined}
              >
                Next
              </Link>
            </div>
          </nav>
        )}
      </section>
    </div>
  );
}
