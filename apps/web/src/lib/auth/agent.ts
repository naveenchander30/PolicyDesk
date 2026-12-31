import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { errorMessage } from "@policydesk/shared/errors";
import { isFromThisSite } from "@/lib/origin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createTokenSupabaseClient, sentToken } from "@/lib/supabase/token";

export type Agent = { supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>; id: string };

export function refuse(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

/**
 * Runs an API route for the signed-in agent, and answers with the reason when
 * nobody is signed in or something fails. proxy.ts does not cover API routes.
 * The browser adds the agent's cookies whichever site a request comes from, so
 * one that changes or sends something must come from a page of this site. The
 * phone app sends its token itself, which no other site can do.
 */
export async function asAgent(request: Request, work: (agent: Agent) => Promise<Response>): Promise<Response> {
  const token = sentToken(request);
  if (!token && request.method !== "GET" && !isFromThisSite(request)) {
    return refuse(403, "This request did not come from PolicyDesk. Open PolicyDesk again and repeat it there.");
  }
  const supabase = token ? createTokenSupabaseClient(token) : await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getClaims(token);
  if (isAuthRetryableFetchError(error)) return refuse(503, errorMessage(error));
  if (!data?.claims) return refuse(401, "Your session has ended. Sign in again.");

  try {
    return await work({ supabase, id: data.claims.sub });
  } catch (error) {
    return refuse(502, errorMessage(error));
  }
}
