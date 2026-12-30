import { cookies as browserCookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { errorMessage } from "@policydesk/shared/errors";
import { refuse } from "@/lib/auth/agent";
import { validateEmail } from "@/lib/auth/auth";
import { LINK_SENT, requestRecoveryLink } from "@/lib/auth/recovery";
import { isFromThisSite } from "@/lib/origin";
import { readJson } from "@/lib/request-body";

/** Emails a link to choose a new password. The answer never says whether the account exists. */
export async function POST(request: Request) {
  if (!isFromThisSite(request)) return refuse(403, "Open PolicyDesk again and ask for the link there.");

  const body = await readJson(request);
  if (typeof body?.email !== "string" || body.email.length > 254 || !validateEmail(body.email)) {
    return refuse(400, "Enter the email address of your account.");
  }

  const { cookies, sending, isDown } = await requestRecoveryLink(
    body.email.trim(),
    request.headers.get("origin")!,
    (await browserCookies()).getAll()
  );
  if (isDown) return refuse(503, errorMessage(new AuthRetryableFetchError("fetch failed", 0)));

  after(() => sending);
  const response = NextResponse.json({ message: LINK_SENT });
  cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
  return response;
}
