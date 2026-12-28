import { NextResponse } from "next/server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { connect } from "@/lib/whatsapp/connect";

export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const form = await request.json().catch(() => null);
    const result = await connect(supabase, form ?? {});
    return "refused" in result ? refuse(422, result.refused) : NextResponse.json(result);
  });
}

/** Forgets the token and the app secret. Conversations stay. */
export function DELETE(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const { error } = await supabase.from("channel_connections").delete().eq("channel", "whatsapp");
    if (error) throw error;
    return new Response(null, { status: 204 });
  });
}
