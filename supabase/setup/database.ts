import { type Migration, MIGRATIONS, OWN_TABLES, readSql, WHICH_HAVE_RUN } from "./migrations.ts";
import type { Row } from "./supabase.ts";

export type Sql = <T = Row>(query: string) => Promise<T[]>;

export const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;
const name = (text: string) => `"${text.replaceAll('"', '""')}"`;

/** What people care about, in their words. */
const COUNTED: [table: string, one: string, many: string][] = [
  ["clients", "client", "clients"], ["policies", "policy", "policies"], ["payments", "payment", "payments"], ["insurance_types", "insurance type", "insurance types"]
];

export type Counts = Record<string, number>;
export type State = {
  missing: Migration[];
  /** Null when there is no PolicyDesk in it yet. */
  counts: Counts | null;
  accounts: string[];
  /** Tables of something else. */
  others: string[];
};

/** Looks at the database and changes nothing. */
export async function look(sql: Sql): Promise<State> {
  const [hasRun] = await sql<Record<string, boolean>>(WHICH_HAVE_RUN);
  const missing = MIGRATIONS.filter(({ number }) => !hasRun[number]);
  const accounts = await sql<{ email: string | null }>("select email from auth.users order by created_at, email");
  const tables = (await sql<{ name: string }>("select tablename as name from pg_tables where schemaname = 'public' order by 1")).map((row) => row.name);
  const isThere = COUNTED.every(([table]) => tables.includes(table));
  return {
    missing,
    counts: isThere ? await count(sql) : null,
    accounts: accounts.map(({ email }) => email ?? "an account without an email"),
    // The first file makes the main tables all at once. Without them, nothing in here is PolicyDesk's.
    others: tables.filter((table) => !isThere || !OWN_TABLES.has(table))
  };
}

export async function count(sql: Sql): Promise<Counts> {
  const [row] = await sql<Counts>(`select ${COUNTED.map(([table]) => `(select count(*)::int from public.${table}) as ${table}`).join(", ")}`);
  return row;
}

export const total = (counts: Counts | null) => Object.values(counts ?? {}).reduce((sum, one) => sum + one, 0);
export const inWords = (counts: Counts) => {
  const parts = COUNTED.map(([table, one, many]) => `${counts[table].toLocaleString("en-IN")} ${counts[table] === 1 ? one : many}`);
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
};

export type AccessLine = { object: string; verdict: string };

/** Who can reach what now, from check-access.sql. */
export async function checkAccess(sql: Sql): Promise<{ isSafe: boolean; problems: AccessLine[]; checked: number }> {
  const rows = await sql(readSql("check-access.sql"));
  // The columns are "order, what, verdict, rules"; only their place is fixed.
  const lines = rows.map((row) => {
    const values = Object.values(row).map(String);
    return { object: values[1], verdict: values[2] };
  });
  const problems = lines.filter(({ verdict }) => !/^(PROTECTED|SEALED)/.test(verdict));
  return { isSafe: problems.length === 0 && lines.length > 0, problems, checked: lines.length };
}

/**
 * Every record as SQL that puts it back into an empty database with the same tables. Records from before 002 have no
 * owner yet. They get this one, because 002 makes the database ask for one.
 */
export async function backUp(sql: Sql, futureOwner: string | null = null): Promise<string> {
  const tables = await sql<{ name: string; columns: string[]; needs: string[] }>(`
    select c.relname as name,
      (select json_agg(a.attname order by a.attnum) from pg_attribute a
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '') as columns,
      (select coalesce(json_agg(distinct f.relname), '[]') from pg_constraint k join pg_class f on f.oid = k.confrelid
        where k.conrelid = c.oid and k.contype = 'f' and f.relnamespace = c.relnamespace and f.oid <> c.oid) as needs
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`);
  const left = new Map(tables.map((table) => [table.name, table]));
  let text = `-- A copy of every PolicyDesk record, made before an update. It contains personal data of clients, so keep it safe.\n` +
    `-- Accounts, passwords and stored files are not in it. To put it back, run it in the SQL Editor of the same project.\n\nbegin;\n` +
    (futureOwner ? `select set_config('request.jwt.claims', ${quote(JSON.stringify({ sub: futureOwner }))}, true);\n` : "");

  while (left.size > 0) {
    // What others point to comes first. Tables that point at each other cannot wait for one another.
    const next = [...left.values()].find(({ needs }) => !needs.some((other) => left.has(other))) ?? [...left.values()][0];
    left.delete(next.name);
    const rows: Row[] = [];
    for (;;) {
      const part = await sql<{ row: Row }>(`select to_jsonb(t) as row from public.${name(next.name)} t order by t.ctid limit 1000 offset ${rows.length}`);
      rows.push(...part.map(({ row }) => row));
      if (part.length < 1000) break;
    }
    if (rows.length === 0) continue;
    const columns = next.columns.map(name).join(", ");
    text += `\ninsert into public.${name(next.name)} (${columns})\nselect ${columns} from jsonb_populate_recordset(null::public.${name(next.name)}, ${quote(JSON.stringify(rows))})\non conflict do nothing;\n`;
  }
  return `${text}\ncommit;\n`;
}
