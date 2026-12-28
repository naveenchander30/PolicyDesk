import { asAgent, isUuid, refuse } from "@/lib/auth/agent";
import { deleteConversation } from "@/lib/messages/files";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return asAgent(async (agent) => {
    if (!isUuid(id)) return refuse(404, "This conversation does not exist.");
    await deleteConversation(agent.supabase, agent.id, id);
    return new Response(null, { status: 204 });
  });
}
