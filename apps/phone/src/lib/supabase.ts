import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";

const env = getSupabaseEnv();
const isBrowser = Platform.OS === "web";

const AUTH_REQUEST_LIMIT_MS = 15_000;

/**
 * When a session cannot be renewed, the library sends data requests with only the public key. The
 * database refuses those as if the record belonged to somebody else, so they are answered here.
 */
function answerWithoutSession(): Response {
  const error = { code: "NOT_SENT", message: "Network request failed" };
  return new Response(JSON.stringify(error), { status: 401 });
}

/**
 * A phone waits for a reply without any limit, and the library does not try to
 * renew a session again while its last request is still open. One lost reply would
 * keep the agent out until the app is closed, so these requests are cut off.
 */
async function fetchWithAuthLimit(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Network request failed")), AUTH_REQUEST_LIMIT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromProject(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (String(input).includes("/auth/v1/")) return fetchWithAuthLimit(input, init);

  const isSignedIn = new Headers(init?.headers).get("Authorization") !== `Bearer ${env.anonKey}`;
  return isSignedIn ? fetch(input, init) : answerWithoutSession();
}

/**
 * The one connection the whole app shares. A second one would not know that the
 * agent has signed in.
 */
export const supabase = createClient(env.url, env.anonKey, {
  auth: {
    // A browser keeps the session in its own storage.
    storage: isBrowser ? undefined : AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
  global: { fetch: fetchFromProject },
});

// Timers stop while a phone app is in the background, so the session has to be
// renewed when the agent comes back to it.
if (!isBrowser) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
