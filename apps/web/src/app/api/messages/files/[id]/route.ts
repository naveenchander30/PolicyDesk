import { asAgent, refuse } from "@/lib/auth/agent";
import { fetchOne } from "@/lib/database";
import { fileHeaders } from "@/lib/messages/file-types";
import { FILE_COLUMNS, type FileMessage, openFile } from "@/lib/messages/files";
import { openConnection } from "@/lib/whatsapp/connection";

/** A received file, only for the agent it was sent to. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return asAgent(request, async ({ supabase }) => {
    const message = await fetchOne<FileMessage>(
      supabase.from("messages").select(FILE_COLUMNS).eq("id", id).not("media_id", "is", null).maybeSingle()
    );
    if (!message) return refuse(404, "This file does not exist.");

    const file = await openFile(supabase, message, message.file_saved ? null : await openConnection(supabase));
    if ("reason" in file) return refuse(410, file.reason);
    return new Response(file.bytes, { headers: fileHeaders(message.media_name, message.media_type!) });
  });
}
