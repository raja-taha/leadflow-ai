import { getOrganizationContext } from "@/lib/security/organization-context";
import { getOrganizationProfile } from "@/services/organization-profile.service";
import { AgencyProfileForm } from "@/components/settings/agency-profile-form";
import type { OrganizationProfile } from "@/types/organization-profile";
import { TimezoneForm } from "@/components/settings/timezone-form";
import { getOrganizationTimeZone } from "@/services/followup.service";

export default async function SettingsPage() {
  const context = await getOrganizationContext();
  let profile: OrganizationProfile | null = null;
  try {
    profile = await getOrganizationProfile();
  } catch {
    profile = null;
  }
  const canEdit = context.role === "owner" || context.role === "admin";
  let timeZone = "UTC";
  try {
    timeZone = await getOrganizationTimeZone();
  } catch {
    timeZone = "UTC";
  }

  return (
    <div className="mx-auto max-w-3xl">
      <p className="text-sm font-medium text-[#1f4f8a]">
        {context.organizationName}
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
        Agency profile
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
        These organization-scoped details are used when drafting lead replies.
        Leave a field blank if it is unknown; LeadFlow AI will not invent agency
        facts.
      </p>
      <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7">
        {profile ? (
          <AgencyProfileForm canEdit={canEdit} profile={profile} />
        ) : (
          <p className="text-sm text-slate-600">
            Agency profile settings are unavailable until the latest database
            migration is applied.
          </p>
        )}
      </section>
      <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7">
        <h2 className="text-lg font-semibold text-slate-950">Timezone</h2>
        <TimezoneForm canEdit={canEdit} timeZone={timeZone} />
      </section>
    </div>
  );
}
