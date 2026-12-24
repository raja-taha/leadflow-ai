import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const allowedDestinations = new Set(["/onboarding", "/reset-password"]);

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const appUrl = new URL(getSupabaseEnv().NEXT_PUBLIC_SITE_URL);
  const code = requestUrl.searchParams.get("code");
  const requestedDestination = requestUrl.searchParams.get("next");
  const destination =
    requestedDestination && allowedDestinations.has(requestedDestination)
      ? requestedDestination
      : "/dashboard";

  if (code) {
    const supabase = await createSupabaseServerClient({
      cookieMode: "read-write",
    });
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(new URL(destination, appUrl));
    }
  }

  return NextResponse.redirect(new URL("/login?error=auth-callback", appUrl));
}
