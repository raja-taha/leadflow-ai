import { getOrganizationContext } from "@/lib/security/organization-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import Link from "next/link";

export default async function DashboardPage() {
  const context = await getOrganizationContext();
  const supabase = await createSupabaseServerClient();
  const { data: firstLead, error } = await supabase
    .from("leads")
    .select("id")
    .eq("organization_id", context.organizationId)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error("Could not load the organization dashboard.");
  }

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <p className="text-sm font-medium text-indigo-700">
          {context.organizationName}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
          Welcome to LeadFlow AI
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
          Your agency workspace is ready. Integrations remain server-side and
          organization data is protected by database policies.
        </p>
        <Link
          className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          href="/dashboard/leads"
        >
          Open leads
        </Link>
      </header>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Workspace</p>
          <h2 className="mt-2 text-lg font-semibold text-slate-900">
            {context.organizationName}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Signed in as {context.userEmail ?? "an authenticated user"} with the{" "}
            {context.role} role.
          </p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:col-span-2">
          <p className="text-sm font-medium text-slate-500">Leads</p>
          {firstLead ? (
            <>
              <h2 className="mt-2 text-lg font-semibold text-slate-900">
                Your workspace is ready
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Lead management is not enabled yet.
              </p>
            </>
          ) : (
            <>
              <h2 className="mt-2 text-lg font-semibold text-slate-900">
                No leads yet
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Leads added to this organization will appear here.
              </p>
            </>
          )}
        </article>
      </div>
    </div>
  );
}
