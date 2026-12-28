import { NextResponse } from "next/server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { checkConnection } from "@/lib/whatsapp/connect";
import { NOT_CONNECTED, openConnection } from "@/lib/whatsapp/connection";

export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const access = await openConnection(supabase);
    if (!access) return refuse(409, NOT_CONNECTED);
    const result = await checkConnection(supabase, access);
    return "refused" in result ? refuse(422, result.refused) : NextResponse.json(result);
  });
}
