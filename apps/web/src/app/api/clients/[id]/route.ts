import { NextResponse } from "next/server";
import { deleteClient, fetchClientContents } from "@/features/clients/client-deletion";
import { sweepFiles } from "@/features/policies/policy-files";
import { asAgent, refuse } from "@/lib/auth/agent";
import { readJson } from "@/lib/request-body";
import { isUuid } from "@/lib/text";

type Context = { params: Promise<{ id: string }> };

const GONE = "This client does not exist any more.";

/** What would go together with this client. */
export function GET(request: Request, { params }: Context) {
  return asAgent(request, async ({ supabase }) => {
    const { id } = await params;
    const contents = isUuid(id) ? await fetchClientContents(supabase, id) : null;
    return contents ? NextResponse.json(contents) : refuse(404, GONE);
  });
}

/** Deletes the client with everything the agent was shown. */
export function DELETE(request: Request, { params }: Context) {
  return asAgent(request, async ({ supabase, id: agentId }) => {
    const { id } = await params;
    const body = await readJson(request);
    if (!isUuid(id) || typeof body?.seen !== "object" || !body.seen) return refuse(400, "It is not clear what to delete.");
    if (!(await fetchClientContents(supabase, id))) return refuse(404, GONE);

    const changed = await deleteClient(supabase, id, body.seen);
    if (!changed) {
      await sweepFiles(supabase, agentId);
      return new Response(null, { status: 204 });
    }
    return NextResponse.json(
      { error: "Something changed since you opened this. Nothing was deleted. Look at it again.", contents: changed },
      { status: 409 }
    );
  });
}
