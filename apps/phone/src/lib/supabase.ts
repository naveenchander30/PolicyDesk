import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv, type SupabaseEnv } from "@/lib/env";

const isBrowser = Platform.OS === "web";

const AUTH_REQUEST_LIMIT_MS = 15_000;
const SIGN_OUT_LIMIT_MS = 5_000;
const RENEWAL_PAUSE_MS = 3_000;

const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status });

/**
 * A phone waits for a reply without any limit, and the library does not try to
 * renew a session again while its last request is still open. One lost reply would
 * keep the agent out until the app is closed, so these requests are cut off.
 */
async function fetchWithLimit(limit: number, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Network request failed")), limit);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

let isSigningOut = false;
let interruptRenewal = () => {};

/**
 * Keeps trying to renew the session until the time is up. The library would do so itself, but with
 * pauses of up to 13 seconds that nothing can interrupt, and signing out has to wait for it.
 */
async function renewSession(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(), AUTH_REQUEST_LIMIT_MS);
  interruptRenewal = () => controller.abort();

  try {
    while (!isSigningOut && !signal.aborted) {
      try {
        const response = await fetch(input, { ...init, signal });
        if (response.status < 500) return response;
      } catch {
        // No connection. The next try may have one.
      }
      if (!signal.aborted) {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, RENEWAL_PAUSE_MS);
          signal.addEventListener("abort", () => resolve());
        });
      }
    }
  } finally {
    clearTimeout(timer);
  }

  // The library forgets the session after this answer, and keeps it after a lost connection.
  if (isSigningOut) return reply(400, { error_code: "session_not_found", message: "Signed out" });
  throw new Error("Network request failed");
}

/**
 * Tells the server that this phone has signed out. The library would keep the session on the phone if
 * this failed, but signing out has to work without a connection too.
 */
async function endSessionOnServer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  await fetchWithLimit(SIGN_OUT_LIMIT_MS, input, init).catch(() => {});
  return new Response(null, { status: 204 });
}

/**
 * When a session cannot be renewed, the library sends data requests with only the public key. The
 * database refuses those as if the record belonged to somebody else, so they are answered here.
 */
const answerWithoutSession = () => reply(401, { code: "NOT_SENT", message: "Network request failed" });

async function fetchFromProject(anonKey: string, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  if (url.includes("/auth/v1/token?grant_type=refresh_token")) return renewSession(input, init);
  if (url.includes("/auth/v1/logout")) return endSessionOnServer(input, init);
  if (url.includes("/auth/v1/")) return fetchWithLimit(AUTH_REQUEST_LIMIT_MS, input, init);

  const isSignedIn = new Headers(init?.headers).get("Authorization") !== `Bearer ${anonKey}`;
  return isSignedIn ? fetch(input, init) : answerWithoutSession();
}

/**
 * The one connection the whole app shares. A second one would not know that the
 * agent has signed in. It is there before any screen that uses it is shown.
 */
export let supabase: SupabaseClient;

/** The project that `supabase` is connected to. */
export let project: SupabaseEnv;

/** Connects the app to a project, in place of the one before. */
export function openProject(next: SupabaseEnv) {
  const { url, anonKey } = (project = next);
  supabase?.auth.stopAutoRefresh();
  supabase = createClient(url, anonKey, {
    auth: {
      // A browser keeps the session in its own storage.
      storage: isBrowser ? undefined : AsyncStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    global: { fetch: (input, init) => fetchFromProject(anonKey, input, init) },
  });
}

/**
 * A connection only for the way through Google. The other one cannot be used: it would tie the mail for a
 * forgotten password to this phone too, and that link is opened in a browser.
 */
export function openGoogleClient(storageKey: string): SupabaseClient {
  return createClient(project.url, project.anonKey, {
    auth: { flowType: "pkce", storage: isBrowser ? undefined : AsyncStorage, storageKey, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetchWithLimit(AUTH_REQUEST_LIMIT_MS, input, init) },
  });
}

const builtFor = getSupabaseEnv();
if (builtFor) openProject(builtFor);

// Timers stop while a phone app is in the background, so the session has to be
// renewed when the agent comes back to it.
if (!isBrowser) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      supabase?.auth.startAutoRefresh();
    } else {
      supabase?.auth.stopAutoRefresh();
    }
  });
}

/**
 * Ends the session on this phone only. Works without a connection too, and fails while it is still stored. Everything
 * else that belongs to signing out is in sign-out.ts.
 */
export async function endSession(): Promise<void> {
  isSigningOut = true;
  interruptRenewal();
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
  } finally {
    isSigningOut = false;
  }
}
