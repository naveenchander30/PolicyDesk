import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

const ALREADY_EXISTS = "23505";

/**
 * Adds a row whose id was made in this browser. When the answer to an earlier try was lost, the row may be
 * there already, and the database refuses the same id a second time. That counts as saved only when the
 * row says exactly what is being saved now.
 */
export async function insertOnce<Row extends { id: string }>(table: string, row: Row): Promise<void> {
  const supabase = createBrowserSupabaseClient();
  const { error } = await supabase.from(table).insert(row);
  if (!error) return;
  if (error.code !== ALREADY_EXISTS) throw error;

  const { data: saved, error: readError } = await supabase.from(table).select("*").eq("id", row.id).maybeSingle();
  if (readError) throw readError;
  if (!saved) throw error;

  if (Object.entries(row).some(([column, value]) => saved[column] !== (value ?? null))) {
    throw new Error("This was already saved when you pressed the button before, with other details. Go back to see it.");
  }
}
