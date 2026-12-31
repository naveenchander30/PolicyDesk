import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";

/** The token of the phone app. It has no cookies, and sends this with each request itself. */
export function sentToken(request: Request): string | undefined {
  return /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
}

/** A connection for whoever sent this token. The phone renews it, so nothing is renewed or kept here. */
export function createTokenSupabaseClient(token: string) {
  const env = getSupabaseEnv();
  return createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
}
