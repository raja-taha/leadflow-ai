import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { selectOrganizationAction } from "@/app/(auth)/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function SelectOrganizationPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  if (!user.email_confirmed_at) {
    redirect("/verify-email");
  }

  const { data: organizations, error } = await supabase
    .from("organizations")
    .select("id, name")
    .order("name");

  if (error) {
    throw new Error("Could not load your organizations.");
  }

  if (organizations.length === 0) {
    redirect("/onboarding");
  }

  return (
    <AuthForm
      action={selectOrganizationAction}
      description="Select a workspace where you have a verified membership."
      submitLabel="Open workspace"
      title="Choose an organization"
    >
      <label
        className="block text-sm font-medium text-slate-700"
        htmlFor="organizationId"
      >
        Organization
        <select
          className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]"
          id="organizationId"
          name="organizationId"
          required
        >
          {organizations.map((organization) => (
            <option key={organization.id} value={organization.id}>
              {organization.name}
            </option>
          ))}
        </select>
      </label>
    </AuthForm>
  );
}
