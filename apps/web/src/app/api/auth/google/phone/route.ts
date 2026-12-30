import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { refuse } from "@/lib/auth/agent";
import { isChallenge, PHONE_COOKIE, PHONE_RETURN } from "@/lib/auth/phone";
import { getSupabaseEnv } from "@/lib/env";
import { isFromThisSite, isHttps, ownOrigin } from "@/lib/origin";
import { readJson } from "@/lib/request-body";

/** Answers with the address at Google, after somebody has agreed on /phone/sign-in to let the phone app in. */
export async function POST(request: Request) {
  if (!isFromThisSite(request)) return refuse(403, "This request did not come from PolicyDesk.");
  const challenge = (await readJson(request))?.challenge;
  if (!isChallenge(challenge)) return refuse(400, "Start again in the PolicyDesk app.");

  const known = await headers();
  (await cookies()).set(PHONE_COOKIE, "agreed", { httpOnly: true, sameSite: "lax", secure: isHttps(known), path: PHONE_RETURN, maxAge: 600 });
  const google = new URL(`${getSupabaseEnv().url}/auth/v1/authorize`);
  google.search = String(new URLSearchParams({
    provider: "google",
    redirect_to: ownOrigin(known) + PHONE_RETURN,
    code_challenge: challenge,
    code_challenge_method: "s256",
    prompt: "select_account"
  }));
  return NextResponse.json({ url: google.href });
}
