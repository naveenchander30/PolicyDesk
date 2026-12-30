import { asAgent, refuse } from "@/lib/auth/agent";
import { answerStopQuestion } from "@/lib/messages/own-message.server";
import { readJson } from "@/lib/request-body";
import { isUuid } from "@/lib/text";

/** The agent said whether a client's message meant that messages must stop. */
export function PATCH(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const body = await readJson(request);
    if (!isUuid(body?.id) || typeof body.stop !== "boolean") return refuse(400, "The answer is incomplete.");
    await answerStopQuestion(supabase, body.id, body.stop);
    return new Response(null, { status: 204 });
  });
}
