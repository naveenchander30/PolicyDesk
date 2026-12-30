import { NextResponse } from "next/server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { fetchOne } from "@/lib/database";
import { conversationWith } from "@/lib/messages/send-message";
import { whatsAppNumber } from "@/lib/phone";
import { readJson } from "@/lib/request-body";
import { isUuid } from "@/lib/text";

/** Finds or starts the conversation with a client. */
export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const body = await readJson(request);
    if (!isUuid(body?.clientId)) return refuse(400, "The client is missing.");

    const client = await fetchOne<{ phone: string }>(
      supabase.from("clients").select("phone").eq("id", body.clientId).maybeSingle()
    );
    if (!client) return refuse(404, "This client does not exist any more.");

    // A client may write from another number than the one on file.
    const { data, error } = await supabase
      .from("conversation_overview")
      .select("id")
      .eq("client_id", body.clientId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(1);
    if (error) throw error;
    if (data.length > 0) return NextResponse.json({ id: data[0].id });

    const phone = whatsAppNumber(client.phone);
    if (!phone) return refuse(409, `"${client.phone}" is not a number WhatsApp can use.`);
    return NextResponse.json({ id: await conversationWith(supabase, phone) });
  });
}
