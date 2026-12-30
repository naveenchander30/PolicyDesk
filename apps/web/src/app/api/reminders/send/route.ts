import { NextResponse } from "next/server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { errorMessage } from "@policydesk/shared/errors";
import { sendReminders } from "@/lib/reminders/send-reminders";
import { readJson } from "@/lib/request-body";
import { NOT_CONNECTED, openConnection } from "@/lib/whatsapp/connection";

export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const body = await readJson(request);
    if (!Array.isArray(body?.clientIds)) return refuse(400, "The list of clients to remind is missing.");

    try {
      const access = await openConnection(supabase);
      if (!access) return refuse(409, NOT_CONNECTED);
      return NextResponse.json(await sendReminders(supabase, access, body.clientIds));
    } catch (error) {
      return refuse(502, `Nothing was sent. ${errorMessage(error)}`);
    }
  });
}
