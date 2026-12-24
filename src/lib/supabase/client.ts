"use client";

import { createBrowserClient } from "@supabase/ssr";
import { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";

const publicSupabaseEnvSchema = z.object({
  url: z.string().url(),
  publishableKey: z.string().min(1),
});

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

export function createSupabaseBrowserClient() {
  if (!client) {
    const env = publicSupabaseEnvSchema.parse({
      url: process.env.NEXT_PUBLIC_SUPABASE_URL,
      publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    });

    client = createBrowserClient<Database>(env.url, env.publishableKey);
  }

  return client;
}
