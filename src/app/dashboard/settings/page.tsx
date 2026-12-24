import { getOrganizationContext } from "@/lib/security/organization-context";
import { getOrganizationProfile } from "@/services/organization-profile.service";
import { AgencyProfileForm } from "@/components/settings/agency-profile-form";
import type { OrganizationProfile } from "@/types/organization-profile";
import { TimezoneForm } from "@/components/settings/timezone-form";
import { getOrganizationTimeZone } from "@/services/followup.service";
import { GmailConnectionPanel } from "@/components/settings/gmail-connection-panel";
import { getCurrentMemberGmailConnection } from "@/services/gmail.service";
import type { GmailConnectionSummary } from "@/types/gmail";
import { listUnmatchedInboundEmails } from "@/services/inbound-email.service";
import { previewBody } from "@/lib/gmail/message-parse";
import type { InboundEmail } from "@/types/gmail";

const gmailNotices: Record<string, string> = {
  connected: "Gmail connected.",
  denied: "Gmail access was not granted.",
  "callback-error": "Gmail could not be connected. Start again from this page.",
  "connect-error": "Gmail connection could not be started.",
  unconfigured: "Gmail is not configured on this server.",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ gmail?: string }>;
}) {
  const context = await getOrganizationContext();
  const params = await searchParams;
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
  let gmailConnection: GmailConnectionSummary = {
    connected: false,
    emailAddress: null,
    status: "unavailable",
    grantedScopes: [],
    needsReauthorization: false,
    lastSyncAt: null,
    lastSyncError: null,
    syncStatus: null,
  };
  try {
    gmailConnection = await getCurrentMemberGmailConnection();
  } catch {
    gmailConnection = {
      connected: false,
      emailAddress: null,
      status: "unavailable",
      grantedScopes: [],
      needsReauthorization: false,
      lastSyncAt: null,
      lastSyncError: null,
      syncStatus: null,
    };
  }
  let unmatched: InboundEmail[] = [];
  try {
    unmatched = await listUnmatchedInboundEmails();
  } catch {
    unmatched = [];
  }
  const gmailNotice = params.gmail
    ? (gmailNotices[params.gmail] ?? null)
    : null;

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
      <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7">
        <h2 className="text-lg font-semibold text-slate-950">Gmail</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Connect your own Gmail account to send approved drafts and synchronize
          inbound replies. LeadFlow AI never sends email automatically.
        </p>
        <GmailConnectionPanel
          connection={gmailConnection}
          notice={gmailNotice}
        />
      </section>
      <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7">
        <h2 className="text-lg font-semibold text-slate-950">
          Unmatched inbound email
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Messages that could not be matched automatically stay here for review.
          LeadFlow AI never sends a reply from this list.
        </p>
        {unmatched.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">
            No unmatched inbound messages.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {unmatched.map((email) => (
              <li className="py-3" key={email.id}>
                <p className="text-sm font-medium text-slate-900">
                  {email.subject || "(No subject)"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  From {email.sender_email} ·{" "}
                  {new Date(email.message_timestamp).toLocaleString()}
                </p>
                <p className="mt-2 text-sm text-slate-700">
                  {previewBody(email.body_text) || "No plain-text preview."}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
