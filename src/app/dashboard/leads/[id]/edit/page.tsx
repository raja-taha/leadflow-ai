import Link from "next/link";
import { notFound } from "next/navigation";
import { LeadForm } from "@/components/leads/lead-form";
import { updateLeadAction } from "@/app/dashboard/leads/actions";
import { AppError } from "@/lib/errors";
import { getLeadFormData } from "@/services/lead.service";

export default async function EditLeadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let formData: Awaited<ReturnType<typeof getLeadFormData>>;
  try {
    formData = await getLeadFormData(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "LEAD_NOT_FOUND") {
      notFound();
    }
    throw error;
  }
  const { lead, members } = formData;

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        className="text-sm font-medium text-indigo-700 hover:text-indigo-900"
        href={`/dashboard/leads/${id}`}
      >
        Back to lead
      </Link>
      <header className="mb-6 mt-4">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
          Edit lead
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Update contact details, qualification, and assignment.
        </p>
      </header>
      <LeadForm action={updateLeadAction} lead={lead} members={members} />
    </div>
  );
}
