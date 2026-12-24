import { notFound, redirect } from "next/navigation";
import { DeleteLeadForm } from "@/components/leads/delete-lead-form";
import { deleteLeadAction } from "@/app/dashboard/leads/actions";
import { AppError } from "@/lib/errors";
import { getLeadDetail } from "@/services/lead.service";

export default async function DeleteLeadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let leadData: Awaited<ReturnType<typeof getLeadDetail>>;
  try {
    leadData = await getLeadDetail(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "LEAD_NOT_FOUND") {
      notFound();
    }
    throw error;
  }
  const { lead, role } = leadData;

  if (role === "member") {
    redirect(`/dashboard/leads/${id}`);
  }

  return (
    <section className="mx-auto mt-8 max-w-xl rounded-2xl border border-red-200 bg-white p-6 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-wide text-red-700">
        Delete confirmation
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-950">
        Delete {lead.name}?
      </h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        This permanently removes the lead and its related follow-up tasks and
        email drafts. This action cannot be undone.
      </p>
      <DeleteLeadForm action={deleteLeadAction} leadId={lead.id} />
    </section>
  );
}
