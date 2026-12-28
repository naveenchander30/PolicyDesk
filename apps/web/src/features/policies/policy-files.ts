import type { SupabaseClient } from "@supabase/supabase-js";
import { TEXTS } from "@policydesk/shared/texts";
import { cut } from "@/lib/text";

// These work with the browser's client and the server's.

/** The same as in the migration, where the folder refuses anything else. */
export const LARGEST_POLICY_FILE = 10 * 1024 * 1024;
const BUCKET = "policy-files";
const PDF = "application/pdf";
/** An upload that is not finished by then never will be. */
const UNFINISHED_MS = 24 * 60 * 60 * 1000;

export type PolicyFile = { id: string; policy_id: string; file_name: string; size: number; created_at: string };

const pathOf = (agentId: string, id: string) => `${agentId}/${id}`;

/** Why these bytes are not kept, or null when they are a PDF of a possible size. */
export function problemOfFile(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return TEXTS.file.empty;
  if (bytes.length > LARGEST_POLICY_FILE) return TEXTS.file.tooLarge;
  return new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-" ? null : TEXTS.file.wrongType;
}

/** The documents of a policy, latest first. Uploads that never finished are not among them. */
export async function fetchPolicyFiles(supabase: SupabaseClient, policyId: string): Promise<PolicyFile[]> {
  const { data, error } = await supabase
    .from("policy_files")
    .select("id, policy_id, file_name, size, created_at")
    .eq("policy_id", policyId)
    .not("size", "is", null)
    .order("created_at", { ascending: false })
    .order("id");
  if (error) throw error;
  return data as PolicyFile[];
}

/**
 * Sends a PDF from the browser straight to the private folder, because it can be too large for a request to
 * the web app. `id` is chosen by the form. Afterwards POST /api/policies/files/<id> checks it, and only then
 * is it listed. The row comes first, so that no file can be left behind that nothing knows of.
 */
export async function uploadPolicyFile(supabase: SupabaseClient, agentId: string, id: string, policyId: string, file: File): Promise<void> {
  if (file.size > LARGEST_POLICY_FILE) throw new Error(TEXTS.file.tooLarge);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = problemOfFile(bytes);
  if (problem) throw new Error(problem);

  const file_name = cut(file.name.replace(/\p{Cc}/gu, " ").trim(), 200) || "policy.pdf";
  const { error } = await supabase.from("policy_files").upsert({ id, policy_id: policyId, file_name }, { onConflict: "id" });
  if (error) throw error;
  const uploaded = await supabase.storage.from(BUCKET).upload(pathOf(agentId, id), bytes, { contentType: PDF, upsert: true });
  if (uploaded.error) throw uploaded.error;
}

/** Looks at what really arrived. A file that is not a PDF is deleted again, and the reason is returned. */
export async function confirmPolicyFile(supabase: SupabaseClient, agentId: string, id: string): Promise<{ problem: string } | { size: number } | null> {
  const { data: row, error } = await supabase.from("policy_files").select("id").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!row) return null;

  const { data, error: missing } = await supabase.storage.from(BUCKET).download(pathOf(agentId, id));
  if (missing) throw missing;
  const bytes = new Uint8Array(await data.arrayBuffer());
  const problem = problemOfFile(bytes);
  if (problem) {
    await deletePolicyFile(supabase, agentId, id);
    return { problem };
  }
  const saved = await supabase.from("policy_files").update({ size: bytes.length }).eq("id", id).select("id");
  if (saved.error) throw saved.error;
  return saved.data.length > 0 ? { size: bytes.length } : null;
}

/** An address that opens the file for one minute, as a download under its own name. Null when there is no such file. */
export async function linkToPolicyFile(supabase: SupabaseClient, agentId: string, id: string): Promise<string | null> {
  const { data: row, error } = await supabase.from("policy_files").select("file_name").eq("id", id).not("size", "is", null).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  const { data, error: unsigned } = await supabase.storage.from(BUCKET).createSignedUrl(pathOf(agentId, id), 60, { download: row.file_name });
  if (unsigned) throw unsigned;
  return data.signedUrl;
}

/** False when it was not there any more. */
export async function deletePolicyFile(supabase: SupabaseClient, agentId: string, id: string): Promise<boolean> {
  const { data, error } = await supabase.from("policy_files").delete().eq("id", id).select("id");
  if (error) throw error;
  await sweepFiles(supabase, agentId);
  return data.length > 0;
}

/**
 * Deletes files whose policy or client is gone. The database remembers them until this has worked, so a failure
 * is not lost: it is written to the log, and the next call tries again. It never makes the deletion before it fail.
 */
export async function sweepFiles(supabase: SupabaseClient, agentId: string): Promise<void> {
  try {
    const unfinished = await supabase
      .from("policy_files")
      .delete()
      .is("size", null)
      .lt("created_at", new Date(Date.now() - UNFINISHED_MS).toISOString());
    if (unfinished.error) throw unfinished.error;

    for (;;) {
      const { data, error } = await supabase.from("removed_files").select("id").order("id").limit(100);
      if (error) throw error;
      if (data.length === 0) return;
      const ids = data.map(({ id }) => id as string);
      const removed = await supabase.storage.from(BUCKET).remove(ids.map((id) => pathOf(agentId, id)));
      if (removed.error) throw removed.error;
      const done = await supabase.from("removed_files").delete().in("id", ids);
      if (done.error) throw done.error;
    }
  } catch (error) {
    console.error("Files of deleted policies are still in the storage folder. This is tried again.", error);
  }
}
