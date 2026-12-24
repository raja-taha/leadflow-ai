import Link from "next/link";
import { AuthField, AuthForm } from "@/components/auth/auth-form";
import { registerAction } from "@/app/(auth)/actions";

export default function RegisterPage() {
  return (
    <AuthForm
      action={registerAction}
      description="Create your account, verify your email, then set up an organization."
      submitLabel="Create account"
      title="Get started"
    >
      <AuthField autoComplete="name" id="fullName" label="Your name" />
      <AuthField autoComplete="email" id="email" label="Email" type="email" />
      <AuthField
        autoComplete="new-password"
        id="password"
        label="Password (at least 12 characters)"
        type="password"
      />
      <p className="text-sm text-slate-600">
        Already have an account?{" "}
        <Link className="font-medium text-indigo-700" href="/login">
          Sign in
        </Link>
      </p>
    </AuthForm>
  );
}
