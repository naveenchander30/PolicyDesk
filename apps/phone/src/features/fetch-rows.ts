// Supabase returns at most this many rows per request and does not say that it left some out.
const MAX_ROWS = 1000;

type Page<T> = { data: T[] | null; error: unknown };
export type Query<T> = { abortSignal: (signal: AbortSignal) => PromiseLike<Page<T>> };

/**
 * Reads the first `limit` rows of a query, or all of them, in as many requests as that takes.
 * The query needs a fixed order, or a row could be missed between two requests.
 */
export async function fetchRows<T>(
  query: (from: number, to: number) => Query<T>,
  signal: AbortSignal,
  limit = Infinity,
): Promise<T[]> {
  const rows: T[] = [];

  while (rows.length < limit) {
    const wanted = Math.min(limit - rows.length, MAX_ROWS);
    const { data, error } = await query(rows.length, rows.length + wanted - 1).abortSignal(signal);
    if (error || !data) throw error ?? new Error();
    rows.push(...data);
    if (data.length < wanted) break;
  }

  return rows;
}
