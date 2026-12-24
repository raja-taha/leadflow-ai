import Link from "next/link";
import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";
import { defaultFollowupDueLocal } from "@/lib/timezone";
import { getLeadDetail } from "@/services/lead.service";
import { getLeadQualification } from "@/services/qualification.service";
import { getLeadEmailDrafts } from "@/services/email-draft.service";
import { getOrganizationProfile } from "@/services/organization-profile.service";
import { QualificationPanel } from "@/components/leads/qualification-panel";
import { EmailDraftPanel } from "@/components/leads/email-draft-panel";
import { EmailActivitySection } from "@/components/leads/email-activity-section";
import { LeadFollowupPanel } from "@/components/leads/lead-followup-panel";
import { getCurrentMemberGmailConnection } from "@/services/gmail.service";
import { listLeadEmailSendAttempts } from "@/services/email-sending.service";
import {
  listLeadInboundEmails,
  listUnmatchedInboundEmails,
} from "@/services/inbound-email.service";
import { InboundEmailSection } from "@/components/leads/inbound-email-section";
import type {
  EmailSendAttempt,
  GmailConnectionSummary,
  InboundEmail,
} from "@/types/gmail";
import { getLeadFollowups } from "@/services/followup.service";
import {
  getLatestLeadRecommendation,
  recommendedDueAtLocal,
} from "@/services/followup-recommendation.service";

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

  let drafts: Awaited<ReturnType<typeof getLeadEmailDrafts>> = [];
  let profile: Awaited<ReturnType<typeof getOrganizationProfile>> | null = null;
  let draftingUnavailable = false;
  try {
    [drafts, profile] = await Promise.all([
      getLeadEmailDrafts(id),
      getOrganizationProfile(),
    ]);
  } catch (error) {
    if (error instanceof AppError && error.code === "LEAD_NOT_FOUND") {
      notFound();
    }
    draftingUnavailable = true;
  }
  const profileIncomplete = profile
    ? [
        profile.businessName,
        profile.businessDescription,
        profile.servicesOffered,
        profile.targetAudience,
        profile.emailSignature,
      ].some((value) => !value)
    : true;

  let followups: Awaited<ReturnType<typeof getLeadFollowups>> | null = null;
  let recommendation: Awaited<ReturnType<typeof getLatestLeadRecommendation>> =
    null;
  let suggestedDueAtLocal: string | null = null;
  try {
    [followups, recommendation] = await Promise.all([
      getLeadFollowups(id),
      getLatestLeadRecommendation(id),
    ]);
    if (recommendation) {
      suggestedDueAtLocal = await recommendedDueAtLocal(recommendation);
    }
  } catch (error) {
    if (error instanceof AppError && error.code === "LEAD_NOT_FOUND") {
      notFound();
    }
    followups = null;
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
  let sendAttempts: EmailSendAttempt[] | null = null;
  try {
    [gmailConnection, sendAttempts] = await Promise.all([
      getCurrentMemberGmailConnection(),
      listLeadEmailSendAttempts(id),
    ]);
  } catch (error) {
    if (error instanceof AppError && error.code === "LEAD_NOT_FOUND") {
      notFound();
    }
    sendAttempts = null;
  }

  let inboundEmails: InboundEmail[] | null = null;
  let unmatchedEmails: InboundEmail[] | null = null;
  try {
    [inboundEmails, unmatchedEmails] = await Promise.all([
      listLeadInboundEmails(id),
      listUnmatchedInboundEmails(),
    ]);
  } catch (error) {
    if (error instanceof AppError && error.code === "LEAD_NOT_FOUND") {
      notFound();
    }
    inboundEmails = null;
    unmatchedEmails = null;
  }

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
      {draftingUnavailable || !profile ? (
        <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7">
          <h2 className="text-xl font-semibold text-slate-950">
            Email response draft
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Email drafting is unavailable until the latest database migration is
            applied.
          </p>
        </section>
      ) : (
        <EmailDraftPanel
          defaultTone={profile.defaultEmailTone ?? "professional"}
          gmailConnection={gmailConnection}
          initialDrafts={drafts}
          leadId={lead.id}
          profileIncomplete={profileIncomplete}
          recipient={lead.email}
          sendAttempts={sendAttempts ?? []}
        />
      )}
      <EmailActivitySection attempts={sendAttempts} />
      <InboundEmailSection
        hasReplied={Boolean(lead.has_replied)}
        inboundEmails={inboundEmails}
        lastInboundAt={lead.last_inbound_at ?? null}
        leadEmail={lead.email}
        leadId={lead.id}
        sendAttempts={sendAttempts ?? []}
        unmatchedEmails={unmatchedEmails}
      />
      {followups ? (
        <LeadFollowupPanel
          canDelete={role !== "member"}
          completed={followups.completed}
          paused={followups.paused}
          leadId={lead.id}
          members={followups.members}
          overdue={followups.overdue}
          recommendation={recommendation}
          defaultDueAtLocal={defaultFollowupDueLocal(followups.timeZone)}
          suggestedDueAtLocal={suggestedDueAtLocal}
          timeZone={followups.timeZone}
          upcoming={followups.upcoming}
        />
      ) : (
        <section className="mt-6 rounded-2xl border border-[#e4e9ef] bg-white p-5 shadow-[0_10px_30px_rgba(16,32,51,0.04)] sm:p-7">
          <h2 className="text-xl font-semibold text-slate-950">Follow-ups</h2>
          <p className="mt-2 text-sm text-slate-600">
            Follow-up tools are unavailable until the latest database migration
            is applied.
          </p>
        </section>
      )}
    </div>
  );
}
