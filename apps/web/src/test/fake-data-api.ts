import { vi } from "vitest";

type Row = Record<string, unknown>;

const MAX_ROWS = 1000;
const NOT_FILTERS = ["select", "order", "offset", "limit", "columns"];

/** A readable id that the database would accept. */
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/**
 * Stands in for the Supabase data API, so that tests run the real code down to the network. It keeps rows in memory and
 * understands the filters, order, paging and counts that the app uses, with the same limit of 1,000 rows per request.
 * Records that a query joins, such as a policy's client, have to be part of the row.
 */
export function fakeDataApi(tables: Record<string, Row[]>) {
  const api = {
    tables,
    requests: [] as { method: string; table: string; body?: Row }[],
    /** Functions of the database, by name. Each gets the values it is called with. */
    functions: {} as Record<string, (values: Row) => unknown>,
    /** While set, every request gets this answer instead. */
    failure: null as { status: number; body: string } | null,
    /** While true, whatever is asked for is done, but the answer never arrives. */
    losesAnswers: false
  };

  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const response = answer(input, init);
    if (api.losesAnswers) throw new TypeError("Failed to fetch");
    return response;
  });

  return api;

  function answer(input: string, init: RequestInit): Response {
    const { pathname, searchParams } = new URL(input);
    const headers = new Headers(init.headers);
    const table = pathname.split("/").pop()!;
    const method = init.method!;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    api.requests.push({ method, table, body });

    if (api.failure) return new Response(method === "HEAD" ? null : api.failure.body, { status: api.failure.status });

    if (pathname.includes("/rpc/")) {
      if (!api.functions[table]) throw new Error(`The fake data API does not know the function "${table}".`);
      return Response.json(api.functions[table](body ?? {}) ?? null);
    }

    const filters = [...searchParams].filter(([name]) => !NOT_FILTERS.includes(name));
    if (filters.some(([name, value]) => name === "id" && !/^(in\.\(|eq\.[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$)/.test(value))) {
      return Response.json({ code: "22P02", message: "invalid input syntax for type uuid" }, { status: 400 });
    }

    if (method === "POST") {
      if (api.tables[table].some((row) => row.id === body.id)) {
        const message = `duplicate key value violates unique constraint "${table}_pkey"`;
        return Response.json({ code: "23505", message }, { status: 409 });
      }
      api.tables[table].push(body);
      return new Response(null, { status: 201 });
    }

    const found = api.tables[table].filter((row) => filters.every(([name, value]) => matches(row, name, value)));
    if (method === "PATCH") found.forEach((row) => Object.assign(row, body));

    if (method === "DELETE") api.tables[table] = api.tables[table].filter((row) => !found.includes(row));

    const order = searchParams.get("order");
    if (order) found.sort((a, b) => compare(a, b, order));

    const offset = Number(searchParams.get("offset") ?? 0);
    const limit = Math.min(Number(searchParams.get("limit") ?? MAX_ROWS), MAX_ROWS);
    const rows = found.slice(offset, offset + limit);
    const isCounted = headers.get("prefer")?.includes("count=exact");

    if (isCounted && offset > 0 && offset >= found.length) {
      return Response.json({ code: "PGRST103", message: "Requested range not satisfiable" }, { status: 416 });
    }

    const wantsOne = headers.get("accept")?.includes("pgrst.object");
    return new Response(method === "HEAD" ? null : JSON.stringify(wantsOne ? rows[0] : rows), {
      headers: { "content-range": `${offset}-${offset + rows.length - 1}/${isCounted ? found.length : "*"}` }
    });
  }
}

function matches(row: Row, name: string, condition: string): boolean {
  if (name === "or") {
    return condition.slice(1, -1).split(",").some((part) => {
      const dot = part.indexOf(".");
      return matches(row, part.slice(0, dot), part.slice(dot + 1));
    });
  }

  const dot = condition.indexOf(".");
  const [operator, wanted] = [condition.slice(0, dot), condition.slice(dot + 1)];
  const value = row[name];
  if (operator === "not") return !matches(row, name, wanted);
  if (operator === "is") return value == null;
  // As in the database, nothing is equal to, different from, before or after an empty value.
  if (value == null) return false;
  if (operator === "eq") return String(value) === wanted;
  if (operator === "neq") return String(value) !== wanted;
  if (operator === "lt") return String(value) < wanted;
  if (operator === "in") return wanted.slice(1, -1).split(",").includes(String(value));
  if (operator === "lte") return String(value) <= wanted;
  if (operator === "gte") return String(value) >= wanted;
  throw new Error(`The fake data API does not know the filter "${operator}".`);
}

function compare(a: Row, b: Row, order: string): number {
  for (const term of order.split(",")) {
    const [name, direction, nulls] = term.split(".");
    const x = a[name] as string | null;
    const y = b[name] as string | null;
    if (x === y) continue;
    if (x == null || y == null) {
      const nullsLast = nulls ? nulls === "nullslast" : direction === "asc";
      return (x == null) === nullsLast ? 1 : -1;
    }
    return x < y === (direction === "asc") ? -1 : 1;
  }
  return 0;
}
