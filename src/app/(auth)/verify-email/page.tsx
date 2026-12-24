import Link from "next/link";

export default function VerifyEmailPage() {
  return (
    <section className="w-full max-w-md rounded-2xl border border-[#e4e9ef] bg-white p-8 shadow-[0_18px_50px_rgba(16,32,51,0.06)]">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
        Check your email
      </h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        If registration was successful, Supabase sent a verification link.
        Follow it to continue to organization setup.
      </p>
      <Link
        className="mt-6 inline-block text-sm font-medium text-[#1f4f8a]"
        href="/login"
      >
        Return to sign in
      </Link>
    </section>
  );
}
