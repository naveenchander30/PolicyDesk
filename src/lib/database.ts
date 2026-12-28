type Failure = { code?: string } | null;

/** One record, or null when there is none. Any failure is thrown, so it cannot pass for "not found". */
export async function fetchOne<T>(query: PromiseLike<{ data: T | null; error: Failure }>): Promise<T | null> {
  const { data, error } = await query;
  // 22P02: the id in the address is not a UUID, so it cannot belong to any record.
  if (error && error.code !== "22P02") throw error;
  return data;
}

/** The count of a query made with `{ count: "exact", head: true }`. A count that is missing never passes for zero. */
export async function fetchCount(query: PromiseLike<{ count: number | null; error: Failure }>): Promise<number> {
  const { count, error } = await query;
  if (error) throw error;
  // Such a request has no reply text, and for a missing table the library then reports no error either.
  if (count === null) throw new Error("The database did not return a count.");
  return count;
}

/**
 * Every row of a query. Supabase returns at most 1,000 rows per request and does not say that there are more, so this
 * asks again until it has them all. The query needs `{ count: "exact" }` and an order without ties.
 */
export async function fetchAllRows<T>(
  fetchPart: (from: number, to: number) => PromiseLike<{ data: T[] | null; count: number | null; error: Failure }>
): Promise<T[]> {
  const rows: T[] = [];
  let total = 0;

  do {
    const { data, count, error } = await fetchPart(rows.length, rows.length + 999);
    if (error) throw error;
    if (!data?.length) break;
    rows.push(...data);
    total = count ?? 0;
  } while (rows.length < total);

  return rows;
}
