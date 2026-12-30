// How people may sign in. `npm run setup -- --sign-in` decides it, and Supabase tells everybody who asks.

import { TEXTS } from "./texts";

export type SignInWays = { password: boolean; google: boolean };

/** What a project allows when nobody has chosen. */
export const USUAL_WAYS: SignInWays = { password: true, google: false };

/** The phone app is opened again with this, followed by a code that only the app which asked can use. */
export const PHONE_LINK = "policydesk://signed-in";

/** Asks the project. Null when it gives no usable answer. */
export async function readSignInWays(project: { url: string; anonKey: string }, init: RequestInit = {}): Promise<SignInWays | null> {
  try {
    const response = await fetch(`${project.url}/auth/v1/settings`, { ...init, headers: { apikey: project.anonKey } });
    const { external } = (await response.json()) as { external?: { email?: unknown; google?: unknown } };
    if (!response.ok || !external) return null;
    return { password: external.email !== false, google: external.google === true };
  } catch {
    return null;
  }
}

/** Why Google did not lead into PolicyDesk, from what comes back in the address. Null when it did. */
export function googleProblem(params: { get(name: string): string | null | undefined }): string | null {
  const code = params.get("error_code");
  // Sign-up is closed, and no account in PolicyDesk is connected with this one.
  if (code === "signup_disabled" || code === "user_banned") {
    return TEXTS.google.noAccess;
  }
  if (code === "identity_already_exists") return TEXTS.google.taken;
  return params.get("error") || code ? TEXTS.google.unfinished : null;
}
