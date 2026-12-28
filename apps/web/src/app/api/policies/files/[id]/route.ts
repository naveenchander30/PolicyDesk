import { NextResponse } from "next/server";
import { confirmPolicyFile, deletePolicyFile, linkToPolicyFile } from "@/features/policies/policy-files";
import { asAgent, refuse } from "@/lib/auth/agent";
import { isUuid } from "@/lib/text";

type Context = { params: Promise<{ id: string }> };

const GONE = "This file does not exist any more.";

/** Opens a policy document of the signed-in agent. */
export function GET(request: Request, { params }: Context) {
  return asAgent(request, async ({ supabase, id: agentId }) => {
    const { id } = await params;
    const link = isUuid(id) ? await linkToPolicyFile(supabase, agentId, id) : null;
    if (!link) return refuse(404, GONE);
    return new Response(null, { status: 302, headers: { Location: link, "Cache-Control": "private, no-store" } });
  });
}

/** Checks a file that the browser has just uploaded, and only then lists it. */
export function POST(request: Request, { params }: Context) {
  return asAgent(request, async ({ supabase, id: agentId }) => {
    const { id } = await params;
    const result = isUuid(id) ? await confirmPolicyFile(supabase, agentId, id) : null;
    if (!result) return refuse(404, GONE);
    return "problem" in result ? refuse(422, result.problem) : NextResponse.json(result);
  });
}

export function DELETE(request: Request, { params }: Context) {
  return asAgent(request, async ({ supabase, id: agentId }) => {
    const { id } = await params;
    return isUuid(id) && (await deletePolicyFile(supabase, agentId, id)) ? new Response(null, { status: 204 }) : refuse(404, GONE);
  });
}
