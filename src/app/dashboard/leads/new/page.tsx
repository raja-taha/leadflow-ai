import Link from "next/link";
import { LeadForm } from "@/components/leads/lead-form";
import { createLeadAction } from "@/app/dashboard/leads/actions";
import { getLeadFormData } from "@/services/lead.service";

export default async function NewLeadPage() {
  const { members } = await getLeadFormData();

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        className="text-sm font-medium text-indigo-700 hover:text-indigo-900"
        href="/dashboard/leads"
      >
        Back to leads
      </Link>
      <header className="mb-6 mt-4">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
          Add a lead
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Enter contact details and choose an organization member if you want to
          assign follow-up ownership.
        </p>
      </header>
      <LeadForm action={createLeadAction} lead={null} members={members} />
    </div>
  );
}
