import { supabase } from "@/lib/supabase";

type NewRow = { id: string };

const ALREADY_EXISTS = "23505";

/**
 * Adds a row whose id was made on this phone. When the answer to an earlier try was lost, the row may be
 * there already, and the database refuses the same id a second time. That counts as saved only when the
 * row says exactly what is being saved now.
 */
export async function insertOnce(table: string, row: NewRow, signal: AbortSignal): Promise<void> {
  const { error } = await supabase.from(table).insert(row).abortSignal(signal);
  if (!error) return;
  if (error.code !== ALREADY_EXISTS) throw error;

  const { data: saved, error: readError } = await supabase
    .from(table)
    .select("*")
    .eq("id", row.id)
    .abortSignal(signal)
    .maybeSingle();
  if (readError) throw readError;
  if (!saved) throw error;

  if (Object.entries(row).some(([column, value]) => saved[column] !== value)) {
    throw new Error("This was already saved when you pressed the button before, with other details. Go back to see it.");
  }
}
