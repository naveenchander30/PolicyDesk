import { cookies } from "next/headers";
import { safeRedirectPath } from "@/lib/auth/auth";
import { NEXT_COOKIE } from "@/lib/auth/google";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/** Where Google and Supabase send the agent back to, with a code that only this browser can use. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const jar = await cookies();
  const nextPage = safeRedirectPath(jar.get(NEXT_COOKIE)?.value);
  jar.delete({ name: NEXT_COOKIE, path: "/api/auth/google/callback" });

  const code = searchParams.get("code");
  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return goTo(nextPage);
  }
  // Only the code of the problem goes on. The page has its own words for it.
  const reason = searchParams.get("error_code") ?? "";
  const problem = new URLSearchParams({ error: "google", ...(/^\w{1,60}$/.test(reason) && { error_code: reason }) });
  return goTo(`${nextPage === "/settings" ? "/settings" : "/login"}?${problem}`);
}

// The address holds a secret for a moment, so it must not be passed on to the next page.
const goTo = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });
