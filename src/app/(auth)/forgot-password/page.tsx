import Link from "next/link";
import { AuthField, AuthForm } from "@/components/auth/auth-form";
import { requestPasswordResetAction } from "@/app/(auth)/actions";

export default function ForgotPasswordPage() {
  return (
    <AuthForm
      action={requestPasswordResetAction}
      description="If the email belongs to an account, we will send reset instructions."
      submitLabel="Send reset link"
      title="Reset your password"
    >
      <AuthField autoComplete="email" id="email" label="Email" type="email" />
      <Link className="block text-sm font-medium text-indigo-700" href="/login">
        Return to sign in
      </Link>
    </AuthForm>
  );
}
