import type { SupabaseClient } from "@supabase/supabase-js";
import { downloadFile } from "@/lib/whatsapp/graph";
import type { Access } from "@/lib/whatsapp/connection";
import { fileTypeOf, isGenuine, WRONG_TYPE } from "./file-types";

export const LARGEST_FILE = 16 * 1024 * 1024;
const BUCKET = "message-files";
const DAYS_AT_WHATSAPP = 7;
const SAVED_AT_ONCE = 10;

export type FileMessage = {
  id: string;
  owner_id: string;
  media_id: string;
  media_type: string | null;
  media_name: string | null;
  file_saved: boolean;
  problem: string | null;
  sent_at: string;
};

export const FILE_COLUMNS = "id, owner_id, media_id, media_type, media_name, file_saved, problem, sent_at";

type OpenedFile = { bytes: Uint8Array<ArrayBuffer>; isSaved: boolean } | { reason: string };

/** The content of a received file: from our own storage, or else from WhatsApp, which is then saved. */
export async function openFile(supabase: SupabaseClient, message: FileMessage, access: Access | null): Promise<OpenedFile> {
  const path = `${message.owner_id}/${message.id}`;
  if (message.file_saved) {
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    if (error) throw error;
    return { bytes: new Uint8Array(await data.arrayBuffer()), isSaved: true };
  }

  const { media_type: mime } = message;
  if (!mime || !fileTypeOf(mime)) return refuseForGood(supabase, message, WRONG_TYPE);
  if (Date.now() - Date.parse(message.sent_at) > DAYS_AT_WHATSAPP * 24 * 60 * 60 * 1000) {
    return refuseForGood(supabase, message, "WhatsApp keeps files for 7 days, and this one was not saved in time. Ask the client to send it again.");
  }
  if (!access) return { reason: "The file is still at WhatsApp, and no number is connected." };

  const answer = await downloadFile(access.accessToken, message.media_id, LARGEST_FILE);
  if (!answer.ok) return { reason: answer.reason };
  if (!isGenuine(mime, answer.data)) return refuseForGood(supabase, message, WRONG_TYPE);

  // Without Storage the file can still be opened while WhatsApp has it.
  const { error } = await supabase.storage.from(BUCKET).upload(path, answer.data, { contentType: mime, upsert: true });
  if (!error) await supabase.from("messages").update({ file_saved: true }).eq("id", message.id);
  return { bytes: answer.data, isSaved: !error };
}

async function refuseForGood(supabase: SupabaseClient, message: FileMessage, reason: string): Promise<OpenedFile> {
  if (!message.problem) await supabase.from("messages").update({ problem: reason }).eq("id", message.id);
  return { reason: message.problem ?? reason };
}

/** Saves files that WhatsApp would soon forget. Returns how many were saved. */
export async function saveWaitingFiles(supabase: SupabaseClient, access: Access): Promise<number> {
  const { data, error } = await supabase
    .from("messages")
    .select(FILE_COLUMNS)
    .not("media_id", "is", null)
    .eq("file_saved", false)
    .is("problem", null)
    .order("sent_at")
    .limit(SAVED_AT_ONCE);
  if (error) throw error;

  let saved = 0;
  // One after the other, because each can take 16 MB of memory.
  for (const message of data as FileMessage[]) {
    const file = await openFile(supabase, message, access);
    if (!("bytes" in file)) continue;
    // Without Storage the rest cannot be saved either.
    if (!file.isSaved) break;
    saved++;
  }
  return saved;
}

/** Deletes a conversation with everything in it. The files go first, or they would be left behind unseen. */
export async function deleteConversation(supabase: SupabaseClient, agentId: string, conversationId: string) {
  for (;;) {
    const { data, error } = await supabase
      .from("messages")
      .select("id")
      .eq("conversation_id", conversationId)
      .eq("file_saved", true)
      .limit(100);
    if (error) throw error;
    if (data.length === 0) break;

    const removed = await supabase.storage.from(BUCKET).remove(data.map(({ id }) => `${agentId}/${id}`));
    if (removed.error) throw removed.error;
    const marked = await supabase.from("messages").update({ file_saved: false }).in("id", data.map(({ id }) => id));
    if (marked.error) throw marked.error;
  }

  const { error } = await supabase.from("conversations").delete().eq("id", conversationId);
  if (error) throw error;
}
