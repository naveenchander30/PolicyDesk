import { asSeen, type RecordStore } from "@policydesk/shared/safe-save";
import { supabase } from "./supabase";

/** What a query for one row needs. The library's own type is too deep for a table known by name only. */
type OneRow = {
  eq(column: string, value: unknown): OneRow;
  is(column: string, value: null): OneRow;
  abortSignal(signal: AbortSignal): { maybeSingle(): PromiseLike<{ data: unknown; error: unknown }> };
};

/** One row of the database, for a form that saves with a RecordSaver. */
export function recordStore<Row extends object>(table: string, id: string, signal: AbortSignal): RecordStore<Row> {
  return {
    async write(changes, expected) {
      const { data, error } = await asSeen(supabase.from(table).update(changes as Record<string, unknown>), { id, ...expected })
        .select("id")
        .abortSignal(signal);
      if (error) throw error;
      return data.length > 0;
    },
    async read() {
      const { data, error } = await (supabase.from(table).select("*") as unknown as OneRow)
        .eq("id", id)
        .abortSignal(signal)
        .maybeSingle();
      if (error) throw error;
      return data as Row | null;
    },
  };
}
