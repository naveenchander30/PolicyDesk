import { cookies } from "next/headers";
import { FORGOT_PAGE, LINK_COOKIE, RESET_PAGE } from "@/lib/auth/recovery";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// The address holds a secret for a moment, so it must not be passed on to the next page.
const goTo = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });

/** Where the emailed link to choose a new password arrives. */
export async function GET(request: Request) {
  const { searchParams, protocol } = new URL(request.url);

  // With the email template from docs/setup.md. Mail scanners open every link, so it
  // is only used up when the new password is sent.
  const token = searchParams.get("token_hash");
  if (token && searchParams.get("type") === "recovery" && /^[\w-]{20,200}$/.test(token)) {
    const isSecure = (request.headers.get("x-forwarded-proto") ?? protocol).startsWith("https");
    (await cookies()).set(LINK_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: isSecure, path: "/api/auth", maxAge: 600 });
    return goTo(RESET_PAGE);
  }

  // With Supabase's own email template. It works only in the browser that asked for the link.
  const code = searchParams.get("code");
  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return goTo(RESET_PAGE);
  }
  return goTo(`${FORGOT_PAGE}?problem=link`);
}
