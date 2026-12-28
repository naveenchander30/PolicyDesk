export const ROWS_PER_PAGE = 25;

/** One page of a list. A page past the end gives the last one. `first` counts from 1. */
export function pageOf<Row>(rows: Row[], requested: number): { rows: Row[]; total: number; first: number; page: number; lastPage: number } {
  const lastPage = Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE));
  const page = Math.min(requested, lastPage);
  const from = (page - 1) * ROWS_PER_PAGE;
  return { rows: rows.slice(from, from + ROWS_PER_PAGE), total: rows.length, first: from + 1, page, lastPage };
}

/** An address with only the parts that are set, such as "/clients?sort=name&page=2". */
export function addressOf(path: string, parts: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(parts)) if (value !== undefined && value !== "" && !(name === "page" && value === 1)) query.set(name, String(value));
  return query.size > 0 ? `${path}?${query}` : path;
}

export const oneText = (value: string | string[] | undefined): string => (typeof value === "string" ? value.trim() : "");
