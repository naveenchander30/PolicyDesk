import { NextResponse } from "next/server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { safeRedirectPath } from "@/lib/auth/auth";
import { googleOptions } from "@/lib/auth/google";
import { readJson } from "@/lib/request-body";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/** Sends a visitor to Google to sign in. */
export async function GET(request: Request) {
  const nextPage = safeRedirectPath(new URL(request.url).searchParams.get("redirect"));
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.signInWithOAuth({ provider: "google", options: await googleOptions(nextPage) });
  return new Response(null, { status: 303, headers: { Location: data.url ?? "/login?error=google", "Cache-Control": "no-store" } });
}

/** Starts connecting one more Google account with the agent's own account. Answers with the address at Google. */
export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const { data, error } = await supabase.auth.linkIdentity({ provider: "google", options: await googleOptions("/settings") });
    if (error) throw error;
    return NextResponse.json({ url: data.url });
  });
}

/** Takes a Google account out, and signs out everybody else, because it may be signed in somewhere. */
export function DELETE(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const id = (await readJson(request))?.id;
    const { data, error } = await supabase.auth.getUserIdentities();
    if (error) throw error;
    const google = data.identities.filter(({ provider }) => provider === "google");
    const identity = google.find(({ identity_id }) => identity_id === id);
    if (!identity) return refuse(404, "This Google account is not connected any more.");
    if (google.length === 1) return refuse(409, "This is the last Google account. Connect another one first, or nobody could sign in with Google.");

    const removed = await supabase.auth.unlinkIdentity(identity);
    if (removed.error) throw removed.error;
    const ended = await supabase.auth.signOut({ scope: "others" });
    return NextResponse.json({ othersSignedOut: !ended.error });
  });
}
