"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnv } from "@/lib/env";

export function createBrowserSupabaseClient() {
  const env = getSupabaseEnv();

  return createBrowserClient(env.url, env.anonKey, {
    // Never sent over a connection that others can read. On this computer there is only http.
    // The server also draws the pages, and has no window.
    cookieOptions: { secure: typeof window !== "undefined" && window.location.protocol === "https:" }
  });
}
