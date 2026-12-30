import { cookies, headers } from "next/headers";
import { isHttps, ownOrigin } from "@/lib/origin";

const CALLBACK = "/api/auth/google/callback";

/** Holds the page to open after Google. Only the server reads it. */
export const NEXT_COOKIE = "policydesk-next";

/** Remembers the page, and gives what Supabase needs to send the agent to Google and back. */
export async function googleOptions(nextPage: string) {
  const known = await headers();
  (await cookies()).set(NEXT_COOKIE, nextPage, { httpOnly: true, sameSite: "lax", secure: isHttps(known), path: CALLBACK, maxAge: 600 });
  return {
    redirectTo: ownOrigin(known) + CALLBACK,
    skipBrowserRedirect: true,
    // Without this Google takes the account that was used last, also when it is the wrong one.
    queryParams: { prompt: "select_account" }
  };
}
