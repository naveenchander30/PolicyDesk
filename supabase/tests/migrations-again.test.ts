// @vitest-environment node

// Somebody runs one of the migration files again, alone, after all of them ran.

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { startMessages } from "./message-project";
import { MIGRATIONS } from "./project";

const { db, runInSqlEditor, startOver } = await startMessages({ open: true });
afterAll(() => db.close());

const files = readdirSync(join(__dirname, "../migrations")).sort();

/** Everything that a migration can change, except the records. */
const PARTS = {
  columns: `select c.relname, a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attgenerated, pg_get_expr(d.adbin, d.adrelid)
    from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped`,
  constraints: `select conrelid::regclass::text, conname, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace`,
  indexes: `select tablename, indexname, indexdef from pg_indexes where schemaname = 'public'`,
  functions: `select oid::regprocedure::text, md5(pg_get_functiondef(oid)), prosecdef, proacl::text from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f'`,
  triggers: `select tgrelid::regclass::text, pg_get_triggerdef(oid) from pg_trigger where not tgisinternal`,
  policies: `select schemaname, tablename, policyname, cmd, roles::text, qual, with_check from pg_policies`,
  tables: `select relname, relrowsecurity, relacl::text, reloptions::text, case when relkind = 'v' then pg_get_viewdef(oid) end
    from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')`
};
const schema = async () => {
  const lines: Record<string, string[]> = {};
  for (const [part, sql] of Object.entries(PARTS)) lines[part] = (await db.query(sql)).rows.map((row) => JSON.stringify(row)).sort();
  return lines;
};

it.each(files.slice(1).map((name, i) => [name, MIGRATIONS[i + 1]]))("%s changes nothing when it runs again", async (_name, sql) => {
  await startOver();
  const before = await schema();
  expect(before.functions.length).toBeGreaterThan(30);
  await runInSqlEditor(sql);
  expect(await schema()).toEqual(before);
});
