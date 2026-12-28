import { NextResponse } from "next/server";
import { asAgent } from "@/lib/auth/agent";
import { saveWaitingFiles } from "@/lib/messages/files";
import { openConnection } from "@/lib/whatsapp/connection";

// Saving several files can take a while on a slow connection.
export const maxDuration = 60;

/** Saves received files before WhatsApp forgets them. The Messages screen asks for it. */
export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const access = await openConnection(supabase);
    return NextResponse.json({ saved: access ? await saveWaitingFiles(supabase, access) : 0 });
  });
}
