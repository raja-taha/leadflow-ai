import { AuthField, AuthForm } from "@/components/auth/auth-form";
import { resetPasswordAction } from "@/app/(auth)/actions";

export default function ResetPasswordPage() {
  return (
    <AuthForm
      action={resetPasswordAction}
      description="Choose a new password for your account."
      submitLabel="Update password"
      title="Set a new password"
    >
      <AuthField
        autoComplete="new-password"
        id="password"
        label="New password (at least 12 characters)"
        type="password"
      />
      <AuthField
        autoComplete="new-password"
        id="confirmPassword"
        label="Confirm new password"
        type="password"
      />
    </AuthForm>
  );
}
