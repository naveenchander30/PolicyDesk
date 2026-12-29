import type { SupabaseClient } from "@supabase/supabase-js";
import { asSeen, type RecordStore } from "@policydesk/shared/safe-save";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

/** What a query for one row needs. The library's own type follows every table and is too deep for a table known by name only. */
type OneRow = {
  eq(column: string, value: unknown): OneRow;
  is(column: string, value: null): OneRow;
  maybeSingle(): PromiseLike<{ data: unknown; error: unknown }>;
};

/** One row of the database, for a form that saves with a RecordSaver. In `key`, null stands for an empty column. */
export function recordStore<Row extends object>(
  table: string,
  key: Record<string, string | null>,
  supabase: SupabaseClient = createBrowserSupabaseClient()
): RecordStore<Row> {
  return {
    async write(changes, expected) {
      const { data, error } = await asSeen(supabase.from(table).update(changes as Record<string, unknown>), { ...key, ...expected }).select("id");
      if (error) throw error;
      return data.length > 0;
    },
    async read() {
      const { data, error } = await asSeen(supabase.from(table).select("*") as unknown as OneRow, key).maybeSingle();
      if (error) throw error;
      return data as Row | null;
    }
  };
}
