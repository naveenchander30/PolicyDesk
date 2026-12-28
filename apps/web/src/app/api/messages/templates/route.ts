import { NextResponse } from "next/server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { NOT_CONNECTED, noteFailure, openConnection } from "@/lib/whatsapp/connection";
import { listTemplates } from "@/lib/whatsapp/templates";

export function GET(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const access = await openConnection(supabase);
    if (!access) return refuse(409, NOT_CONNECTED);

    const templates = await listTemplates(access.accessToken, access.connection.account_id);
    if (templates.ok) return NextResponse.json({ templates: templates.data });
    await noteFailure(supabase, access, templates);
    return refuse(502, templates.reason);
  });
}
