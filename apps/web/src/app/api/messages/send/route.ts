import { NextResponse } from "next/server";
import { asAgent, isUuid, refuse } from "@/lib/auth/agent";
import { sendInConversation } from "@/lib/messages/reply";

export function POST(request: Request) {
  return asAgent(async ({ supabase }) => {
    const body = await request.json().catch(() => null);
    if (!isUuid(body?.id) || !isUuid(body?.conversationId)) return refuse(400, "The message is incomplete.");

    const answer = await sendInConversation(supabase, body);
    return "refused" in answer ? refuse(409, answer.refused) : NextResponse.json(answer);
  });
}
