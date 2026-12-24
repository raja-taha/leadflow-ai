import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-5 py-10">
      <Link
        className="mb-6 text-xl font-bold tracking-tight text-slate-900"
        href="/"
      >
        LeadFlow <span className="text-indigo-600">AI</span>
      </Link>
      {children}
    </main>
  );
}
