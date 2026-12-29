// The part of Supabase's data API and Storage that the app uses, on top of the
// Postgres in project.ts. The app's real queries then run against the real
// tables, functions and access rules.

import { type Row, type startPostgres } from "./project";

type Project = Pick<Awaited<ReturnType<typeof startPostgres>>, "db">;
export type Caller = { role: "anon" | "authenticated"; id?: string };

const name = (text: string) => {
  if (!/^\w+$/.test(text)) throw new Error(`Not a name: ${text}`);
  return `"${text}"`;
};
const literal = (value: unknown): string => {
  if (value === null || value === undefined) return "null";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return `'${text.replaceAll("'", "''")}'`;
};

/** Splits at commas that are not inside brackets or quotes. */
function split(text: string): string[] {
  const parts = [""];
  let depth = 0;
  let isQuoted = false;
  for (const letter of text) {
    if (letter === '"') isQuoted = !isQuoted;
    if (!isQuoted && letter === "(") depth++;
    if (!isQuoted && letter === ")") depth--;
    if (letter === "," && depth === 0 && !isQuoted) parts.push("");
    else parts[parts.length - 1] += letter;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}

function condition(column: string, test: string): string {
  const [, not, operator, raw] = /^(not\.)?(\w+)\.([^]*)$/.exec(test)!;
  const value = raw.replace(/^"([^]*)"$/, "$1");
  const comparisons: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
  let sql: string;
  if (comparisons[operator]) sql = `${column} ${comparisons[operator]} ${literal(value)}`;
  else if (operator === "is" && ["null", "true", "false"].includes(value)) sql = `${column} is ${value}`;
  else if (operator === "ilike") sql = `${column} ilike ${literal(value.replaceAll("*", "%"))}`;
  else if (operator === "in") {
    const values = split(value.slice(1, -1)).map((item) => literal(item.replace(/^"([^]*)"$/, "$1")));
    sql = values.length > 0 ? `${column} in (${values.join(", ")})` : "false";
  } else throw new Error(`Not part of the stand-in: ${test}`);
  return not ? `not (${sql})` : sql;
}

const NOT_FILTERS = ["select", "order", "limit", "offset", "on_conflict", "columns"];

export function createDataApi({ db }: Project) {
  const files = new Map<string, { bytes: Uint8Array<ArrayBuffer>; type: string }>();

  async function as<T>(caller: Caller, work: (run: (sql: string) => Promise<Row[]>) => Promise<T>): Promise<T> {
    return db.transaction(async (tx) => {
      const claims = JSON.stringify({ role: caller.role, sub: caller.id });
      await tx.exec(`select set_config('role', ${literal(caller.role)}, true), set_config('request.jwt.claims', ${literal(claims)}, true)`);
      return work(async (sql) => (await tx.query<Row>(sql)).rows);
    });
  }

  /** How two tables belong together: the condition, and whether there can be many. */
  async function link(from: string, to: string, by?: string) {
    const { rows } = await db.query<{ is_many: boolean; pairs: [string, string][] }>(
      `select c.conrelid = $2::regclass as is_many, (
         select json_agg(json_build_array(a.attname, b.attname))
         from unnest(c.conkey, c.confkey) as k(a, b)
         join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.a
         join pg_attribute b on b.attrelid = c.confrelid and b.attnum = k.b
       ) as pairs
       from pg_constraint c
       where c.contype = 'f' and (c.conrelid, c.confrelid) in (($1::regclass, $2::regclass), ($2::regclass, $1::regclass))
         and ($3::text is null or c.conname = $3)`,
      [`public.${from}`, `public.${to}`, by ?? null]
    );
    if (!rows[0]) throw new Error(`${from} and ${to} are not linked.`);
    // The real one refuses to choose as well.
    if (rows.length > 1) throw new Error(`${from} and ${to} are linked more than once. Name the link.`);
    return rows[0];
  }

  /** Turns "id, clients(name)" into SQL. Filters for a linked table are written as "clients.name". */
  async function selection(table: string, alias: string, select: string, query: URLSearchParams, path = "") {
    const parts: string[] = [];
    const conditions: string[] = [];

    for (const [key, test] of query) {
      if (path === "" && key === "or") {
        const options = split(test.slice(1, -1)).map((option) => {
          const dot = option.indexOf(".");
          return condition(`${alias}.${name(option.slice(0, dot))}`, option.slice(dot + 1));
        });
        conditions.push(`(${options.join(" or ")})`);
      } else if (key.startsWith(path) && !key.slice(path.length).includes(".") && !NOT_FILTERS.includes(key.slice(path.length))) {
        conditions.push(condition(`${alias}.${name(key.slice(path.length))}`, test));
      }
    }

    for (const part of split(select.replace(/\s+/g, " "))) {
      const linked = /^(\w+)(?:!(?!inner\()(\w+))?(!inner)?\(([^]*)\)$/.exec(part);
      if (!linked) {
        parts.push(part === "*" ? `to_jsonb(${alias})` : `jsonb_build_object(${literal(part)}, ${alias}.${name(part)})`);
        continue;
      }
      const [, other, by, isInner, inside] = linked;
      const inner = `${alias}_${other}`;
      const { is_many, pairs } = await link(table, other, by);
      const child = await selection(other, inner, inside, query, `${path}${other}.`);
      const joined = [
        ...pairs.map(([a, b]) => (is_many ? `${inner}.${name(a)} = ${alias}.${name(b)}` : `${alias}.${name(a)} = ${inner}.${name(b)}`)),
        ...child.conditions
      ].join(" and ");
      const rows = `select ${child.row} as row from public.${name(other)} ${inner} where ${joined}${child.end}`;
      parts.push(`jsonb_build_object(${literal(other)}, ${is_many ? `(select coalesce(jsonb_agg(row), '[]') from (${rows}) x)` : `(${rows})`})`);
      if (isInner) conditions.push(`exists (select 1 from public.${name(other)} ${inner} where ${joined})`);
    }

    const order = split(query.get(`${path}order`) ?? "").map((item) => {
      const [column, ...rest] = item.split(".");
      return `${alias}.${name(column)} ${rest.join(" ").replace("nullsfirst", "nulls first").replace("nullslast", "nulls last")}`;
    });
    const limit = query.get(`${path}limit`);
    const end =
      (order.length > 0 ? ` order by ${order.join(", ")}` : "") +
      (limit || path === "" ? ` limit ${Math.min(Number(limit ?? 1000), 1000)}` : "") +
      ` offset ${Number(query.get(`${path}offset`) ?? 0)}`;
    return { row: parts.join(" || "), conditions, end };
  }

  const answer = (status: number, body?: unknown, headers = {}) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

  function answerRows(request: Request, rows: unknown[], headers = {}, status = 200) {
    if (!request.headers.get("Accept")?.includes("vnd.pgrst.object")) return answer(status, rows, headers);
    return rows.length === 1
      ? answer(status, rows[0], headers)
      : answer(406, { code: "PGRST116", message: "Cannot coerce the result to a single JSON object", details: `The result contains ${rows.length} rows` });
  }

  async function read(request: Request, table: string, query: URLSearchParams, caller: Caller) {
    const { row, conditions, end } = await selection(table, "t", query.get("select") ?? "*", query);
    const where = conditions.length > 0 ? ` where ${conditions.join(" and ")}` : "";
    return as(caller, async (run) => {
      const [{ total }] = await run(`select count(*)::int as total from public.${name(table)} t${where}`);
      const rows = await run(`select ${row} as row from public.${name(table)} t${where}${end}`);
      const start = Number(query.get("offset") ?? 0);
      const range = `${rows.length > 0 ? `${start}-${start + rows.length - 1}` : "*"}/${total}`;
      return answerRows(request, rows.map((item) => item.row), { "Content-Range": range });
    });
  }

  async function write(request: Request, table: string, query: URLSearchParams, caller: Caller) {
    const target = `public.${name(table)}`;
    const wish = request.headers.get("Prefer") ?? "";
    const { conditions } = await selection(table, "t", "*", query);
    const where = conditions.length > 0 ? ` where ${conditions.join(" and ")}` : "";
    let sql: string;

    if (request.method === "DELETE") {
      sql = `delete from ${target} t${where}`;
    } else if (request.method === "PATCH") {
      const changes = Object.entries((await request.json()) as Row).map(([column, value]) => `${name(column)} = ${literal(value)}`);
      sql = `update ${target} t set ${changes.join(", ")}${where}`;
    } else {
      const rows = [await request.json()].flat() as Row[];
      const columns = [...new Set(rows.flatMap(Object.keys))].map(name).join(", ");
      const conflict = split(query.get("on_conflict") ?? "").map(name);
      sql = `insert into ${target} as t (${columns}) select ${columns} from jsonb_populate_recordset(null::${target}, ${literal(rows)})`;
      if (wish.includes("ignore-duplicates")) sql += ` on conflict (${conflict.join(", ")}) do nothing`;
      if (wish.includes("merge-duplicates")) {
        sql += ` on conflict (${conflict.join(", ")}) do update set ${conflict.map((column) => `${column} = excluded.${column}`).join(", ")}`;
      }
    }

    const wantsRows = wish.includes("return=representation");
    // Before the transaction, which would wait for itself: this may ask the database how two tables belong together.
    const { row } = await selection(table, "t", query.get("select") ?? "*", new URLSearchParams());
    return as(caller, async (run) => {
      if (!wantsRows) {
        await run(sql);
        return answer(request.method === "POST" ? 201 : 204);
      }
      const rows = await run(`with t as (${sql} returning t.*) select ${row} as row from t`);
      return answerRows(request, rows.map((item) => item.row), {}, request.method === "POST" ? 201 : 200);
    });
  }

  async function call(request: Request, fn: string, params: URLSearchParams, caller: Caller) {
    const body = await request.text();
    const values = Object.entries((body ? JSON.parse(body) : {}) as Row).map(([key, value]) => `${name(key)} => ${literal(value)}`);
    const { rows: [facts] } = await db.query<{ proretset: boolean }>("select proretset from pg_proc where proname = $1", [fn]);
    if (!facts) return answer(404, { code: "PGRST202", message: `Could not find the function ${fn}` });
    const query = `public.${name(fn)}(${values.join(", ")})`;
    return as(caller, async (run) => {
      if (facts.proretset) {
        const order = split(params.get("order") ?? "").map((item) => name(item.split(".")[0]));
        const start = Number(params.get("offset") ?? 0);
        const rows = await run(
          `select to_jsonb(r) as row, count(*) over ()::int as total from ${query} r
           ${order.length > 0 ? `order by ${order.join(", ")}` : ""} limit ${Math.min(Number(params.get("limit") ?? 1000), 1000)} offset ${start}`
        );
        const range = rows.length > 0 ? `${start}-${start + rows.length - 1}/${rows[0].total}` : "*/0";
        return answerRows(request, rows.map((item) => item.row), { "Content-Range": range });
      }
      // A function without a result gives an empty text here, and nothing over the real data API.
      const { row } = (await run(`select ${query} as row`))[0];
      return answer(200, row === "" ? null : row);
    });
  }

  /** Storage with the rule of the migration: everyone has only their own folder. */
  async function store(request: Request, path: string, caller: Caller) {
    // Files of messages are kept under their path alone, all others with their folder in front.
    const [, action, bucket, inside = ""] = /^(authenticated\/|sign\/|list\/)?([\w-]+)\/?(.*)$/.exec(path)!;
    const keep = (name: string) => (bucket === "message-files" ? name : `${bucket}/${name}`);
    if (request.method === "DELETE") {
      const { prefixes } = await request.json();
      for (const name of prefixes as string[]) if (name.startsWith(`${caller.id}/`)) files.delete(keep(name));
      return answer(200, []);
    }
    if (action === "list/") {
      const { prefix, limit = 100, offset = 0 } = await request.json();
      const folder = `${keep(prefix)}/`;
      const names = prefix === caller.id ? [...files.keys()].filter((key) => key.startsWith(folder)).map((key) => key.slice(folder.length)) : [];
      return answer(200, names.sort().slice(offset, offset + limit).map((name) => ({ name, id: name, metadata: {} })));
    }
    const file = keep(inside);
    if (!caller.id || !inside.startsWith(`${caller.id}/`)) return answer(400, { statusCode: "404", error: "not_found", message: "Object not found" });
    if (request.method === "GET") {
      const found = files.get(file);
      return found ? new Response(found.bytes, { headers: { "Content-Type": found.type } }) : answer(400, { message: "Object not found" });
    }
    if (action === "sign/") {
      return files.has(file) ? answer(200, { signedURL: `/object/sign/${bucket}/${inside}?token=t` }) : answer(400, { message: "Object not found" });
    }
    files.set(file, { bytes: new Uint8Array(await request.arrayBuffer()), type: request.headers.get("Content-Type") ?? "" });
    return answer(200, { Key: `${bucket}/${inside}` });
  }

  /** Answers a request to /rest/v1 or /storage/v1. */
  async function handle(request: Request, caller: Caller): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    try {
      if (pathname.startsWith("/storage/v1/object/")) return await store(request, pathname.replace("/storage/v1/object/", ""), caller);
      const path = pathname.replace("/rest/v1/", "");
      if (path.startsWith("rpc/")) return await call(request, path.slice(4), searchParams, caller);
      if (request.method === "GET" || request.method === "HEAD") return await read(request, path, searchParams, caller);
      return await write(request, path, searchParams, caller);
    } catch (error) {
      const { code, message, detail } = error as { code?: string; message: string; detail?: string };
      const status = code === "23505" || code === "23503" ? 409 : code === "42501" ? (caller.role === "anon" ? 401 : 403) : 400;
      return answer(status, { code: code ?? "XX000", message, details: detail ?? null, hint: null });
    }
  }

  return { handle, files };
}
