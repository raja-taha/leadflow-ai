import { redirect } from "next/navigation";
import { AuthField, AuthForm } from "@/components/auth/auth-form";
import { createOrganizationAction } from "@/app/(auth)/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function OnboardingPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: membership, error } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error("Could not check organization onboarding status.");
  }

  if (membership) {
    redirect("/dashboard");
  }

  return (
    <AuthForm
      action={createOrganizationAction}
      description="Create the organization for your agency. You will be its owner."
      submitLabel="Create organization"
      title="Set up your workspace"
    >
      <AuthField id="name" label="Organization name" />
      <AuthField
        id="slug"
        label="Organization slug (lowercase letters, numbers, and hyphens)"
      />
    </AuthForm>
  );
}
