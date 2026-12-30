import { NextResponse } from "next/server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { sendInConversation } from "@/lib/messages/reply";
import { readJson } from "@/lib/request-body";
import { isUuid } from "@/lib/text";

export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const body = await readJson(request);
    if (!isUuid(body?.id) || !isUuid(body?.conversationId)) return refuse(400, "The message is incomplete.");

    const answer = await sendInConversation(supabase, body);
    return "refused" in answer ? refuse(409, answer.refused) : NextResponse.json(answer);
  });
}
