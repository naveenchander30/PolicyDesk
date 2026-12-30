import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { errorMessage } from "@policydesk/shared/errors";
import { refuse } from "@/lib/auth/agent";
import { isRecovering, LINK_COOKIE, LINK_INVALID, passwordProblem, refusedPassword } from "@/lib/auth/recovery";
import { isFromThisSite } from "@/lib/origin";
import { readJson } from "@/lib/request-body";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/** Saves the new password of an agent who came through the emailed link. */
export async function POST(request: Request) {
  if (!isFromThisSite(request)) return refuse(403, "Open the link from the email again.");

  const body = await readJson(request);
  const problem = passwordProblem(body?.password);
  if (problem) return refuse(400, problem);

  try {
    const supabase = await createServerSupabaseClient();
    const jar = await cookies();
    const token = jar.get(LINK_COOKIE)?.value;
    if (token) {
      const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: token });
      if (isAuthRetryableFetchError(error)) throw error;
      // Used up now, whether it was still valid or not.
      jar.delete({ name: LINK_COOKIE, path: "/api/auth" });
      if (error) return refuse(410, LINK_INVALID);
    }
    if (!(await isRecovering(supabase))) return refuse(410, LINK_INVALID);

    const { data, error } = await supabase.auth.updateUser({ password: body.password });
    if (error) {
      const reason = refusedPassword(error);
      if (reason) return refuse(400, reason);
      throw error;
    }

    // The session of the link would allow another change of the password for an hour. A new one, made with the
    // password, does not. Whoever knew the old password may still be signed in somewhere as well.
    const { error: notSignedIn } = await supabase.auth.signInWithPassword({ email: data.user.email!, password: body.password });
    const ended = await supabase.auth.signOut({ scope: notSignedIn ? "global" : "others" });
    return NextResponse.json({ email: data.user.email, signedIn: !notSignedIn, othersSignedOut: !ended.error });
  } catch (error) {
    return refuse(503, `The password was not confirmed as changed. ${errorMessage(error)}`);
  }
}
