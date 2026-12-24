import Link from "next/link";
import { formatInTimeZone } from "@/lib/timezone";
import type { FollowupOverview } from "@/types/followup";

function listHref(overview: FollowupOverview, page: number, bucket?: string) {
  const params = new URLSearchParams();
  const query = overview.query;
  if (query.q) params.set("q", query.q);
  if (query.status) params.set("status", query.status);
  if (query.priority) params.set("priority", query.priority);
  if (query.assignee) params.set("assignee", query.assignee);
  if (query.dueFrom) params.set("dueFrom", query.dueFrom);
  if (query.dueTo) params.set("dueTo", query.dueTo);
  if ((bucket ?? query.bucket) !== "all") {
    params.set("bucket", bucket ?? query.bucket);
  }
  if (query.sortBy !== "due_at") params.set("sortBy", query.sortBy);
  if (query.direction !== "asc") params.set("direction", query.direction);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `/dashboard/follow-ups?${search}` : "/dashboard/follow-ups";
}

const fieldClass =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]";

export function FollowupList({ overview }: { overview: FollowupOverview }) {
  const totalPages = Math.max(
    1,
    Math.ceil(overview.totalCount / overview.pageSize),
  );
  const buckets = [
    ["today", "Today", overview.counts.today],
    ["upcoming", "Upcoming", overview.counts.upcoming],
    ["overdue", "Overdue", overview.counts.overdue],
    ["completed", "Completed", overview.counts.completed],
    ["cancelled", "Cancelled", overview.counts.cancelled],
    ["paused", "Paused", overview.counts.paused],
  ] as const;

  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#1f4f8a]">Follow-up desk</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
            Follow-ups
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Times are stored in UTC and shown in {overview.timeZone}.
          </p>
        </div>
        <Link
          className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white"
          href="/dashboard/follow-ups/new"
        >
          Create follow-up
        </Link>
      </header>

      <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {buckets.map(([bucket, label, count]) => (
          <Link
            className={`rounded-2xl border p-4 shadow-[0_10px_30px_rgba(16,32,51,0.04)] ${
              overview.query.bucket === bucket
                ? "border-[#1f4f8a] bg-white"
                : "border-[#e4e9ef] bg-white"
            }`}
            href={listHref(overview, 1, bucket)}
            key={bucket}
          >
            <p className="text-sm font-medium text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-semibold text-slate-950">
              {count}
            </p>
          </Link>
        ))}
      </section>

      <form className="mt-6 grid gap-3 rounded-2xl border border-[#e4e9ef] bg-white p-4 md:grid-cols-3 xl:grid-cols-6">
        <label className="text-sm font-medium text-slate-700">
          Search
          <input
            className={fieldClass}
            defaultValue={overview.query.q}
            name="q"
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Status
          <select
            className={fieldClass}
            defaultValue={overview.query.status ?? ""}
            name="status"
          >
            <option value="">All</option>
            <option value="pending">Pending</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Priority
          <select
            className={fieldClass}
            defaultValue={overview.query.priority ?? ""}
            name="priority"
          >
            <option value="">All</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Assignee
          <select
            className={fieldClass}
            defaultValue={overview.query.assignee ?? ""}
            name="assignee"
          >
            <option value="">All</option>
            <option value="unassigned">Unassigned</option>
            {overview.members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.full_name ?? member.email ?? "Member"}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Due from
          <input
            className={fieldClass}
            defaultValue={overview.query.dueFrom ?? ""}
            name="dueFrom"
            type="date"
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Due to
          <input
            className={fieldClass}
            defaultValue={overview.query.dueTo ?? ""}
            name="dueTo"
            type="date"
          />
        </label>
        <input name="bucket" type="hidden" value={overview.query.bucket} />
        <label className="text-sm font-medium text-slate-700">
          Sort
          <select
            className={fieldClass}
            defaultValue={overview.query.sortBy}
            name="sortBy"
          >
            <option value="due_at">Due date</option>
            <option value="title">Title</option>
            <option value="priority">Priority</option>
            <option value="status">Status</option>
            <option value="created_at">Created</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Direction
          <select
            className={fieldClass}
            defaultValue={overview.query.direction}
            name="direction"
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </label>
        <div className="flex items-end">
          <button
            className="rounded-lg bg-[#1f4f8a] px-4 py-2 text-sm font-semibold text-white"
            type="submit"
          >
            Apply filters
          </button>
        </div>
      </form>

      <section className="mt-6 overflow-hidden rounded-2xl border border-[#e4e9ef] bg-white">
        {overview.tasks.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              No follow-ups match these filters
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Create a task or clear filters to see scheduled work.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Lead</th>
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Due</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {overview.tasks.map((task) => (
                  <tr className="border-t border-slate-100" key={task.id}>
                    <td className="px-4 py-3">
                      <Link
                        className="font-medium text-[#1f4f8a]"
                        href={`/dashboard/leads/${task.lead_id}`}
                      >
                        {task.leadName}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        className="font-semibold text-slate-950"
                        href={`/dashboard/follow-ups/${task.id}`}
                      >
                        {task.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          task.overdue ? "font-semibold text-red-700" : ""
                        }
                      >
                        {formatInTimeZone(task.due_at, overview.timeZone)}
                        {task.overdue ? " · Overdue" : ""}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {task.assignedLabel ?? "Unassigned"}
                    </td>
                    <td className="px-4 py-3 capitalize">{task.priority}</td>
                    <td className="px-4 py-3 capitalize">{task.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="mt-4 flex items-center justify-between text-sm">
        <p className="text-slate-600">
          Page {overview.page} of {totalPages}
        </p>
        <div className="flex gap-2">
          {overview.page > 1 && (
            <Link
              className="rounded-lg border border-slate-300 px-3 py-1.5"
              href={listHref(overview, overview.page - 1)}
            >
              Previous
            </Link>
          )}
          {overview.page < totalPages && (
            <Link
              className="rounded-lg border border-slate-300 px-3 py-1.5"
              href={listHref(overview, overview.page + 1)}
            >
              Next
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
