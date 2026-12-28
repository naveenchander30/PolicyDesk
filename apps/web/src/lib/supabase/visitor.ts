import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";

/** For requests that come without a signed-in agent. It can only do what the public key allows. */
export function createVisitorSupabaseClient() {
  const env = getSupabaseEnv();
  return createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
