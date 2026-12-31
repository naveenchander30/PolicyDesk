import type { SupabaseClient } from "@supabase/supabase-js";
import { type Columns, type Field, FIELDS, type ImportKind } from "@policydesk/shared/import-fields";
import { type Cell, keyOf, textOf } from "@policydesk/shared/import-values";
import type { Table } from "@/lib/tables/table";

/** How one sheet of an earlier import was read. */
export type Layout = {
  /** The headings in their order, in small letters without spaces and signs. */
  headings: string[];
  kind: ImportKind | "skip";
  columns: Columns;
  monthFirst: boolean;
};

export type PastLayout = Layout & { fileName: string };

/** Titles, and sometimes a letterhead, stand above the headings. */
const ROWS_TO_SEARCH = 50;
const LONGEST_HEADING = 200;

export const layoutKeys = (cells: Cell[]): string[] => {
  const keys = Array.from(cells, (cell) => {
    const isLong = typeof cell === "string" && cell.length > LONGEST_HEADING;
    // A heading in signs only, such as "#", still tells one file from another.
    return isLong ? "" : keyOf(textOf(cell)) || textOf(cell);
  });
  // Excel often keeps empty columns at the end.
  while (keys.at(-1) === "") keys.pop();
  return keys;
};

/** The ways in which files were read before, the latest first. */
export async function fetchLayouts(supabase: SupabaseClient): Promise<PastLayout[]> {
  const { data, error } = await supabase
    .from("imports")
    .select("file_name, layouts")
    // Somebody who took an import back may have done so because of its columns.
    .is("undone_at", null)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(50);
  // The database is older than migration 014. Importing works without a memory.
  if (error?.code === "42703") return [];
  if (error) throw error;
  return data.flatMap(({ file_name, layouts }) => (layouts as Layout[]).map((layout) => ({ ...layout, fileName: file_name })));
}

/** Where the columns of an earlier file are in this one, or null when the headings are not the same. */
function placesIn(keys: string[], layout: Layout): Columns | null {
  if (keys.length !== layout.headings.length) return null;
  if (keys.every((key, i) => key === layout.headings[i])) return layout.columns;

  // The same headings in another order. Two that are alike could then be mixed up.
  const sorted = [...layout.headings].sort();
  if (![...keys].sort().every((key, i) => key === sorted[i])) return null;
  const moved = Object.entries(layout.columns).map(([field, column]) => [field, layout.headings[column]] as const);
  if (moved.some(([, key]) => !key || keys.indexOf(key) !== keys.lastIndexOf(key))) return null;
  return Object.fromEntries(moved.map(([field, key]) => [field, keys.indexOf(key)]));
}

export type Found = { top: number; columns: Columns; layout: PastLayout };

/** Looks for a sheet with the same headings. A row or a kind that the agent chose has to fit as well. */
export function findLayout(rows: Table["rows"], past: PastLayout[], chosen: { top?: number; kind?: ImportKind | "skip" }): Found | null {
  if (past.length === 0) return null;
  const candidates = (chosen.top === undefined ? rows.slice(0, ROWS_TO_SEARCH) : [rows[chosen.top]]).map(({ cells }) => layoutKeys(cells));
  for (const layout of past) {
    if (chosen.kind && chosen.kind !== layout.kind) continue;
    // One heading alone can be in any file.
    if (layout.headings.filter(Boolean).length < 2) continue;
    for (const [i, keys] of candidates.entries()) {
      const places = placesIn(keys, layout);
      if (!places) continue;
      const known: Field[] = layout.kind === "skip" ? [] : FIELDS[layout.kind];
      const columns = Object.fromEntries(Object.entries(places).filter(([field]) => known.includes(field as Field)));
      return { top: chosen.top ?? i, columns, layout };
    }
  }
  return null;
}
