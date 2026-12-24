import { FollowupForm } from "@/components/follow-ups/followup-form";
import { getFollowupFormData } from "@/services/followup.service";
import { defaultFollowupDueLocal } from "@/lib/timezone";

export default async function NewFollowupPage({
  searchParams,
}: {
  searchParams: Promise<{ leadId?: string }>;
}) {
  const { leadId } = await searchParams;
  const data = await getFollowupFormData();

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
        Create follow-up
      </h1>
      <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 sm:p-7">
        <FollowupForm
          leadId={leadId}
          leads={data.leads}
          members={data.members}
          defaultDueAtLocal={defaultFollowupDueLocal(data.timeZone)}
          timeZone={data.timeZone}
        />
      </section>
    </div>
  );
}
