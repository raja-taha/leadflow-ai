import Link from "next/link";
import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";
import { getLeadDetail } from "@/services/lead.service";
import { getLeadQualification } from "@/services/qualification.service";
import { QualificationPanel } from "@/components/leads/qualification-panel";

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 break-words text-sm text-slate-900">
        {value || "—"}
      </dd>
    </div>
  );
}

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let leadData: Awaited<ReturnType<typeof getLeadDetail>>;
  let qualification: Awaited<ReturnType<typeof getLeadQualification>>;
  try {
    [leadData, qualification] = await Promise.all([
      getLeadDetail(id),
      getLeadQualification(id),
    ]);
  } catch (error) {
    if (error instanceof AppError && error.code === "LEAD_NOT_FOUND") {
      notFound();
    }
    throw error;
  }
  const { lead, assignedMember, role } = leadData;

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        className="text-sm font-medium text-[#1f4f8a] hover:text-[#173c6b]"
        href="/dashboard/leads"
      >
        Back to leads
      </Link>
      <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#1f4f8a]">
            {lead.company ?? "Lead details"}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">
            {lead.name}
          </h1>
        </div>
        <div className="flex gap-2">
          <Link
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            href={`/dashboard/leads/${lead.id}/edit`}
          >
            Edit lead
          </Link>
          {role !== "member" && (
            <Link
              className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
              href={`/dashboard/leads/${lead.id}/delete`}
            >
              Delete
            </Link>
          )}
        </div>
      </header>

      <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7">
        <h2 className="text-lg font-semibold text-slate-900">
          Contact and qualification
        </h2>
        <dl className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2">
          <Detail label="Email" value={lead.email} />
          <Detail label="Phone" value={lead.phone} />
          <Detail label="Company" value={lead.company} />
          <Detail label="Source" value={lead.source} />
          <Detail label="Status" value={lead.status} />
          <Detail label="Temperature" value={lead.temperature} />
          <Detail
            label="Assigned member"
            value={
              assignedMember?.full_name ??
              assignedMember?.email ??
              (lead.assigned_to ? "Organization member" : null)
            }
          />
          <Detail
            label="Created"
            value={new Date(lead.created_at).toLocaleString()}
          />
          <Detail
            label="Last updated"
            value={new Date(lead.updated_at).toLocaleString()}
          />
        </dl>
        <div className="mt-7 border-t border-slate-200 pt-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Original inquiry
          </h2>
          <p className="mt-2 min-h-8 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
            {lead.message || "No inquiry message provided."}
          </p>
        </div>
      </section>
      <QualificationPanel
        initialQualification={qualification}
        leadId={lead.id}
      />
    </div>
  );
}
