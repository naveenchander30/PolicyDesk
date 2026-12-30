import { NextResponse } from "next/server";
import { undoImport } from "@/features/transfer/import.server";
import { sweepFiles } from "@/features/policies/policy-files";
import { asAgent, refuse } from "@/lib/auth/agent";
import { readJson } from "@/lib/request-body";
import { isUuid } from "@/lib/text";

/** Takes back a whole import. `accept` is the later work that the agent agreed to lose. */
export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return asAgent(request, async ({ supabase, id: agentId }) => {
    const { id } = await params;
    if (!isUuid(id)) return refuse(404, "This import does not exist.");
    const body = await readJson(request);

    const lost = await undoImport(supabase, id, body?.accept ?? null);
    if (!lost) {
      await sweepFiles(supabase, agentId);
      return new Response(null, { status: 204 });
    }
    return NextResponse.json(
      { error: "You have worked with these records since. Nothing was deleted yet.", lost },
      { status: 409 }
    );
  });
}
