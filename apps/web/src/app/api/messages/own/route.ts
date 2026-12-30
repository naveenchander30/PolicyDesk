import { asAgent, refuse } from "@/lib/auth/agent";
import { answerOwnMessage, recordOwnMessage } from "@/lib/messages/own-message.server";
import { readJson } from "@/lib/request-body";
import { isUuid } from "@/lib/text";

const done = () => new Response(null, { status: 204 });

/** The agent opened their own WhatsApp with this text. */
export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const body = await readJson(request);
    const isComplete =
      isUuid(body?.id) && isUuid(body.clientId) && typeof body.text === "string" &&
      Array.isArray(body.paymentIds) && body.paymentIds.every(isUuid);
    if (!isComplete) return refuse(400, "The message is incomplete.");

    const refused = await recordOwnMessage(supabase, body);
    return refused ? refuse(409, refused) : done();
  });
}

/** The agent said whether it was sent. */
export function PATCH(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const body = await readJson(request);
    if (!isUuid(body?.id) || typeof body.sent !== "boolean") return refuse(400, "The answer is incomplete.");
    await answerOwnMessage(supabase, body.id, body.sent);
    return done();
  });
}
