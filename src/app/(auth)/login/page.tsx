import Link from "next/link";
import { AuthField, AuthForm } from "@/components/auth/auth-form";
import { loginAction } from "@/app/(auth)/actions";

export default function LoginPage() {
  return (
    <AuthForm
      action={loginAction}
      description="Sign in to your agency workspace."
      submitLabel="Sign in"
      title="Welcome back"
    >
      <AuthField autoComplete="email" id="email" label="Email" type="email" />
      <AuthField
        autoComplete="current-password"
        id="password"
        label="Password"
        type="password"
      />
      <p className="text-right text-sm">
        <Link
          className="font-medium text-indigo-700 hover:text-indigo-800"
          href="/forgot-password"
        >
          Forgot password?
        </Link>
      </p>
      <p className="text-sm text-slate-600">
        New to LeadFlow AI?{" "}
        <Link className="font-medium text-indigo-700" href="/register">
          Create an account
        </Link>
      </p>
    </AuthForm>
  );
}
