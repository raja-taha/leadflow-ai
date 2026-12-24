"use client";

import { useActionState } from "react";
import type { ReactNode } from "react";
import type { AuthActionState } from "@/lib/auth/validation";

type AuthAction = (
  previousState: AuthActionState,
  formData: FormData,
) => Promise<AuthActionState>;

export function AuthForm({
  action,
  title,
  description,
  submitLabel,
  children,
}: {
  action: AuthAction;
  title: string;
  description: string;
  submitLabel: string;
  children: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <section className="w-full max-w-md rounded-2xl border border-[#e4e9ef] bg-white p-8 shadow-[0_18px_50px_rgba(16,32,51,0.06)]">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
        {title}
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
      <form action={formAction} className="mt-6 space-y-4">
        {children}
        {state.error && (
          <p aria-live="polite" className="text-sm text-red-700" role="alert">
            {state.error}
          </p>
        )}
        {state.notice && (
          <p
            aria-live="polite"
            className="text-sm text-emerald-700"
            role="status"
          >
            {state.notice}
          </p>
        )}
        <button
          className="w-full rounded-lg bg-[#1f4f8a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173c6b] disabled:cursor-not-allowed disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? "Please wait..." : submitLabel}
        </button>
      </form>
    </section>
  );
}

export function AuthField({
  id,
  label,
  type = "text",
  autoComplete,
  required = true,
}: {
  id: string;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  required?: boolean;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700" htmlFor={id}>
      {label}
      <input
        autoComplete={autoComplete}
        className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 outline-none focus:border-[#1f4f8a] focus:ring-2 focus:ring-[#d7e4f4]"
        id={id}
        name={id}
        required={required}
        type={type}
      />
    </label>
  );
}
