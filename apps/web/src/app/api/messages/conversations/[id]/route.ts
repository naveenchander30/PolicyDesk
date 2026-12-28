import { asAgent, refuse } from "@/lib/auth/agent";
import { deleteConversation } from "@/lib/messages/files";
import { isUuid } from "@/lib/text";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return asAgent(request, async (agent) => {
    if (!isUuid(id)) return refuse(404, "This conversation does not exist.");
    await deleteConversation(agent.supabase, agent.id, id);
    return new Response(null, { status: 204 });
  });
}
