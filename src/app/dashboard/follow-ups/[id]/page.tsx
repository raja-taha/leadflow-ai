import Link from "next/link";
import { notFound } from "next/navigation";
import { FollowupForm } from "@/components/follow-ups/followup-form";
import { FollowupStatusForm } from "@/components/follow-ups/followup-status-form";
import { AppError } from "@/lib/errors";
import { formatInTimeZone } from "@/lib/timezone";
import { getOrganizationContext } from "@/lib/security/organization-context";
import { getFollowupFormData } from "@/services/followup.service";
import { defaultFollowupDueLocal } from "@/lib/timezone";

export default async function FollowupDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const context = await getOrganizationContext();
  let data: Awaited<ReturnType<typeof getFollowupFormData>>;
  try {
    data = await getFollowupFormData(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "FOLLOWUP_NOT_FOUND") {
      notFound();
    }
    throw error;
  }
  if (!data.task) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        className="text-sm font-medium text-[#1f4f8a]"
        href="/dashboard/follow-ups"
      >
        Back to follow-ups
      </Link>
      <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#1f4f8a]">
            {data.task.leadName}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">
            {data.task.title}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {formatInTimeZone(data.task.due_at, data.timeZone)} ·{" "}
            {data.task.status}
            {data.task.overdue ? " · Overdue" : ""}
          </p>
        </div>
        <FollowupStatusForm
          canDelete={context.role !== "member"}
          task={data.task}
        />
      </header>
      <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 sm:p-7">
        <FollowupForm
          leads={data.leads}
          defaultDueAtLocal={defaultFollowupDueLocal(data.timeZone)}
          members={data.members}
          task={data.task}
          timeZone={data.timeZone}
        />
      </section>
    </div>
  );
}
