"use client";

import { useActionState } from "react";
import { updateAgencyProfileAction } from "@/app/dashboard/settings/actions";
import { emailDraftTones } from "@/services/email-draft.validation";
import type { OrganizationProfile } from "@/types/organization-profile";

const toneLabels = {
  professional: "Professional",
  friendly: "Friendly",
  conversational: "Conversational",
  persuasive: "Persuasive",
  formal: "Formal",
} as const;

export function AgencyProfileForm({
  profile,
  canEdit,
}: {
  profile: OrganizationProfile;
  canEdit: boolean;
}) {
  const [state, formAction, isPending] = useActionState(
    updateAgencyProfileAction,
    {},
  );

  return (
    <form action={formAction} className="mt-6 space-y-4">
      <label className="block text-sm font-medium text-slate-700">
        Business name
        <input
          className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4] disabled:bg-slate-50"
          defaultValue={profile.businessName ?? ""}
          disabled={!canEdit}
          maxLength={120}
          name="businessName"
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Business description
        <textarea
          className="mt-1.5 block min-h-28 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4] disabled:bg-slate-50"
          defaultValue={profile.businessDescription ?? ""}
          disabled={!canEdit}
          maxLength={2000}
          name="businessDescription"
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Website URL
        <input
          className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4] disabled:bg-slate-50"
          defaultValue={profile.websiteUrl ?? ""}
          disabled={!canEdit}
          maxLength={500}
          name="websiteUrl"
          placeholder="https://"
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Services offered
        <textarea
          className="mt-1.5 block min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4] disabled:bg-slate-50"
          defaultValue={profile.servicesOffered ?? ""}
          disabled={!canEdit}
          maxLength={2000}
          name="servicesOffered"
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Target audience
        <textarea
          className="mt-1.5 block min-h-20 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4] disabled:bg-slate-50"
          defaultValue={profile.targetAudience ?? ""}
          disabled={!canEdit}
          maxLength={1000}
          name="targetAudience"
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Preferred email signature
        <textarea
          className="mt-1.5 block min-h-20 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4] disabled:bg-slate-50"
          defaultValue={profile.emailSignature ?? ""}
          disabled={!canEdit}
          maxLength={1000}
          name="emailSignature"
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Default email tone
        <select
          className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4] disabled:bg-slate-50"
          defaultValue={profile.defaultEmailTone ?? ""}
          disabled={!canEdit}
          name="defaultEmailTone"
        >
          <option value="">No default yet</option>
          {emailDraftTones.map((tone) => (
            <option key={tone} value={tone}>
              {toneLabels[tone]}
            </option>
          ))}
        </select>
      </label>

      {state.error && (
        <p className="text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      {state.success && (
        <p className="text-sm text-emerald-700" role="status">
          {state.success}
        </p>
      )}

      {canEdit ? (
        <button
          className="rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b] disabled:opacity-60"
          disabled={isPending}
          type="submit"
        >
          {isPending ? "Saving..." : "Save agency profile"}
        </button>
      ) : (
        <p className="text-sm text-slate-600">
          Only owners and admins can update these details.
        </p>
      )}
    </form>
  );
}
