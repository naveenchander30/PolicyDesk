import type { SupabaseClient } from "@supabase/supabase-js";

/** Made by the newest file in supabase/migrations. A database without it is older than this app. */
export const NEWEST_TABLE = "notification_devices";

export type DatabaseState = "ready" | "missing" | "old";

// A table does not go away again, so one good answer is enough for as long as the server runs.
let isReady = false;

/** Whether the tables are there that this version needs. Any other trouble is left to the pages, which explain it. */
export async function databaseState(supabase: SupabaseClient): Promise<DatabaseState> {
  if (isReady) return "ready";
  const isMissing = async (table: string) => {
    const { error } = await supabase.from(table).select("id").limit(1);
    if (!error) return false;
    // The data API does not know the table, or Postgres does not.
    return ["PGRST205", "42P01"].includes(error.code) ? true : null;
  };
  const isOld = await isMissing(NEWEST_TABLE);
  if (isOld) return (await isMissing("clients")) ? "missing" : "old";
  isReady = isOld === false;
  return "ready";
}
