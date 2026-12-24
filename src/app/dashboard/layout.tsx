import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import {
  AuthenticationRequiredError,
  EmailVerificationRequiredError,
  OrganizationAccessDeniedError,
  OrganizationMembershipMissingError,
  getOrganizationContext,
} from "@/lib/security/organization-context";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import type { OrganizationContext } from "@/lib/security/organization-context";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  let context: OrganizationContext;
  try {
    context = await getOrganizationContext();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      redirect("/login");
    }

    if (error instanceof EmailVerificationRequiredError) {
      redirect("/verify-email");
    }

    if (error instanceof OrganizationMembershipMissingError) {
      redirect("/onboarding");
    }

    if (error instanceof OrganizationAccessDeniedError) {
      redirect("/organizations/select");
    }

    throw error;
  }

  return <DashboardShell context={context}>{children}</DashboardShell>;
}
