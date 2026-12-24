"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  forgotPasswordSchema,
  loginSchema,
  organizationSchema,
  registrationSchema,
  resetPasswordSchema,
} from "@/lib/auth/validation";
import { logger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/env";

type ActionState = { error?: string; notice?: string };

const activeOrganizationCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
};

function formValues(formData: FormData): Record<string, FormDataEntryValue> {
  return Object.fromEntries(formData.entries());
}

export async function registerAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = registrationSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      error:
        "Enter a name, valid email, and password of at least 12 characters.",
    };
  }

  const supabase = await createSupabaseServerClient({
    cookieMode: "read-write",
  });
  const env = getSupabaseEnv();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback?next=/onboarding`,
    },
  });

  if (error) {
    logger.error("auth.registration.failed", error);
    return {
      error:
        "We could not complete registration. Check your details and try again.",
    };
  }

  if (data.session) {
    redirect("/onboarding");
  }

  redirect("/verify-email");
}

export async function loginAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = loginSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: "Enter a valid email address and password." };
  }

  const supabase = await createSupabaseServerClient({
    cookieMode: "read-write",
  });
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    logger.warn("auth.login.rejected");
    return { error: "Email or password is incorrect." };
  }

  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient({
    cookieMode: "read-write",
  });
  const { error } = await supabase.auth.signOut();
  if (error) {
    logger.error("auth.logout.failed", error);
    throw new Error("Could not sign out. Please try again.");
  }

  const cookieStore = await cookies();
  cookieStore.delete("active_organization_id");
  redirect("/login");
}

export async function requestPasswordResetAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = forgotPasswordSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: "Enter a valid email address." };
  }

  const supabase = await createSupabaseServerClient({
    cookieMode: "read-write",
  });
  const env = getSupabaseEnv();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    {
      redirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback?next=/reset-password`,
    },
  );

  if (error) {
    logger.error("auth.password_reset.request_failed", error);
  }

  return {
    notice:
      "If an account exists for that email, password reset instructions will be sent.",
  };
}

export async function resetPasswordAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = resetPasswordSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      error: "Use a 12-character password and enter it the same way twice.",
    };
  }

  const supabase = await createSupabaseServerClient({
    cookieMode: "read-write",
  });
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "This password reset link is invalid or has expired." };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    logger.error("auth.password_reset.update_failed", error);
    return {
      error: "Password could not be updated. Request a new reset link.",
    };
  }

  redirect("/dashboard");
}

export async function createOrganizationAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = organizationSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: "Enter a valid organization name and URL-safe slug." };
  }

  const supabase = await createSupabaseServerClient({
    cookieMode: "read-write",
  });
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

  const { data: organizationId, error } = await supabase.rpc(
    "create_organization_with_owner",
    {
      p_name: parsed.data.name,
      p_slug: parsed.data.slug,
    },
  );

  if (error || !organizationId) {
    logger.error("organization.create.failed", error);
    return {
      error:
        "The organization could not be created. Check whether its slug is already in use.",
    };
  }

  const cookieStore = await cookies();
  cookieStore.set(
    "active_organization_id",
    organizationId,
    activeOrganizationCookie,
  );
  redirect("/dashboard");
}

export async function selectOrganizationAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const organizationId = formData.get("organizationId");
  if (typeof organizationId !== "string") {
    return { error: "Choose an organization." };
  }

  const supabase = await createSupabaseServerClient({
    cookieMode: "read-write",
  });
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
    .eq("organization_id", organizationId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !membership) {
    return { error: "You do not have access to that organization." };
  }

  const cookieStore = await cookies();
  cookieStore.set(
    "active_organization_id",
    membership.organization_id,
    activeOrganizationCookie,
  );
  redirect("/dashboard");
}
