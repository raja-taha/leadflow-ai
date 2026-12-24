import { redirect } from "next/navigation";
import { AuthField, AuthForm } from "@/components/auth/auth-form";
import { createOrganizationAction } from "@/app/(auth)/actions";
import { logger } from "@/lib/logger";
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

  if (!user.email_confirmed_at) {
    redirect("/verify-email");
  }

  const { data: membership, error } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (error) {
    logger.error(
      `organization.onboarding.membership_lookup_failed:${error.code}`,
    );
    throw new Error(
      "Could not check organization onboarding status. Verify the Supabase tenancy migration is applied.",
    );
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
