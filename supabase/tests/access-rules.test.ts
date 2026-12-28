// @vitest-environment node

// Runs the real migration files in a real Postgres that lives inside this
// process, then lets a stranger and a second agent try to reach the records of
// the first one.

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

// Children first, so that deleting in this order never meets a link.
const TABLES = ["reminder_logs", "payments", "policies", "clients", "insurance_types"] as const;

type Table = (typeof TABLES)[number];
type Row = Record<string, unknown>;
type Run = (sql: string, params?: unknown[]) => Promise<Row[]>;

const readFile = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const INITIAL_SCHEMA = readFile("migrations/001_initial_schema.sql");
const ACCESS_RULES = readFile("migrations/002_agent_access_rules.sql");
const PAYMENT_RULES = readFile("migrations/003_payment_rules.sql");
const CHECK_ACCESS = readFile("check-access.sql");

let db: PGlite;

beforeAll(async () => {
  db = await PGlite.create({ extensions: { uuid_ossp } });
  // project_admin stands for the role behind Supabase's SQL Editor, which is
  // not a superuser.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role project_admin bypassrls;
    create schema extensions;
    create extension "uuid-ossp" with schema extensions;
    grant usage on schema extensions to public;
  `);
}, 60_000);

afterAll(() => db.close());

/** A Supabase project with the first migration, as it was before the access rules. */
async function createProject({ open }: { open: boolean }) {
  await db.exec(`
    reset all;
    set search_path = public, extensions;
    drop schema if exists public, auth cascade;
    create schema public authorization project_admin;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::uuid $$;
    grant usage on schema public, auth to anon, authenticated, project_admin;
    grant select, references on auth.users to project_admin;
  `);

  if (open) {
    await db.exec(`
      alter default privileges for role project_admin in schema public
        grant all on tables to anon, authenticated;
    `);
  }

  await runInSqlEditor(INITIAL_SCHEMA);

  if (open) {
    for (const table of TABLES) {
      await runInSqlEditor(`create policy "Allow everyone" on ${table} using (true) with check (true)`);
    }
  }
}

/** The SQL Editor sends a whole file at once. */
async function runInSqlEditor(sql: string) {
  await db.exec("set role project_admin");
  try {
    return await db.exec(sql);
  } catch (error) {
    await db.exec("rollback");
    throw error;
  } finally {
    await db.exec("reset role");
  }
}

/** The data API runs each request in its own transaction, with the role and account of the token it came with. */
function requestsAs(role: string, account?: string): Run {
  return (sql, params) =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)", [
        role,
        JSON.stringify({ role, sub: account })
      ]);
      return (await tx.query<Row>(sql, params)).rows;
    });
}

const publicKey = requestsAs("anon");
const admin = requestsAs("project_admin");

async function createAccount(email: string) {
  const { rows } = await db.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [email]);
  return rows[0].id;
}

/** Adds one linked record to every table, with the same columns the apps send. None of them is the owner. */
async function addRecords(run: Run): Promise<Record<Table, string>> {
  async function insert(table: Table, record: Row) {
    const columns = Object.keys(record);
    const [row] = await run(
      `insert into ${table} (${columns.join(", ")}) values (${columns.map((_, i) => `$${i + 1}`).join(", ")}) returning *`,
      Object.values(record)
    );
    return row.id as string;
  }

  const insurance_types = await insert("insurance_types", { name: "Motor" });
  const clients = await insert("clients", { name: "Asha", phone: "98765 43210", email: null, notes: "Calls after 6" });
  const policies = await insert("policies", {
    client_id: clients,
    insurance_type_id: insurance_types,
    policy_number: "POL-1",
    premium_amount: 12000,
    due_date: "2026-12-01",
    frequency: "yearly"
  });
  const payments = await insert("payments", {
    policy_id: policies,
    amount_due: 12000,
    due_date: "2026-12-01",
    status: "pending"
  });
  const reminder_logs = await insert("reminder_logs", {
    payment_id: payments,
    destination_phone: "919876543210",
    template_name: "payment_reminder_detail",
    status: "pending"
  });

  return { insurance_types, clients, policies, payments, reminder_logs };
}

/** Inserts a copy of an own record with some columns changed: $1 are the changes, $2 is the record. */
const insertCopy = (table: Table) =>
  `insert into ${table} select (jsonb_populate_record(own, $1)).* from ${table} own where id = $2`;

async function allRows(where = "") {
  const rows: Row[][] = [];
  for (const table of TABLES) {
    rows.push((await db.query<Row>(`select * from ${table} ${where} order by id`)).rows);
  }
  return rows;
}

async function accessReport() {
  const [report] = await runInSqlEditor(CHECK_ACCESS);
  return report.rows.map((row) => String(row.access).split(":")[0]);
}

describe.each([
  ["open to everyone, with leftover rules that allow everything", true],
  ["closed", false]
] as const)("a project where new tables are %s", (_, open) => {
  let agentA: string;
  let agentB: string;
  let a: Record<Table, string>;
  let b: Record<Table, string>;
  let asA: Run;
  let asB: Run;
  let recordsOfA: Row[][];

  const currentRecordsOfA = () => allRows(`where owner_id = '${agentA}'`);

  beforeAll(async () => {
    await createProject({ open });
    agentA = await createAccount("agent-a@example.test");
    asA = requestsAs("authenticated", agentA);
    a = await addRecords(admin);
    await admin(
      `insert into payments (policy_id, amount_due, amount_paid, due_date, status) values
        ($1, 7000, 0, '2026-09-01', 'paid'), ($1, 5000, 0, '2026-10-01', 'overdue'), ($1, -500, 0, '2026-11-01', 'pending')`,
      [a.policies]
    );

    // Without this the tests below could pass on a project that was never open.
    if (open) {
      expect(await publicKey("select name from clients")).toEqual([{ name: "Asha" }]);
    }
    expect(new Set(await accessReport())).toEqual(new Set([open ? "OPEN" : "BLOCKED"]));

    await runInSqlEditor(ACCESS_RULES);
    await runInSqlEditor(PAYMENT_RULES);
    recordsOfA = await currentRecordsOfA();

    agentB = await createAccount("agent-b@example.test");
    asB = requestsAs("authenticated", agentB);
    b = await addRecords(asB);
  });

  // Whatever was tried, agent A must not lose, gain or find changed a single record.
  afterEach(async () => {
    expect(await currentRecordsOfA()).toEqual(recordsOfA);
  });

  it("gives the existing records to the only account", async () => {
    for (const table of TABLES) {
      expect(await asA(`select id from ${table} where id = $1`, [a[table]]), table).toHaveLength(1);
    }
  });

  it("fills in the owner that the apps do not send", async () => {
    for (const table of TABLES) {
      expect(await asB(`select id, owner_id from ${table}`), table).toEqual([{ id: b[table], owner_id: agentB }]);
    }
  });

  it.each(TABLES)("gives nothing from %s to someone who only has the public key", async (table) => {
    for (const attempt of [
      `select * from ${table}`,
      `insert into ${table} default values`,
      `update ${table} set created_at = now()`,
      `delete from ${table}`,
      `truncate ${table} cascade`
    ]) {
      await expect(publicKey(attempt), attempt).rejects.toThrow(`permission denied for table ${table}`);
    }
  });

  // A statement that names a column, in "where" or "returning", must also satisfy
  // the rule for reading. That would hide a loose rule for changing or deleting,
  // so the attempts below name none.
  it.each(TABLES)("keeps agent A's %s from agent B", async (table) => {
    expect(await asB(`select id from ${table}`)).toEqual([{ id: b[table] }]);

    // Change and take over every record there is
    await asB(`update ${table} set created_at = now()`);
    await asB(`update ${table} set owner_id = $1`, [agentB]);
    await expect(asB(`truncate ${table} cascade`)).rejects.toThrow("permission denied");

    // Overwrite a record through an upsert, add one in A's name, hand one over to A
    const upsert = `${insertCopy(table)} on conflict (id) do update set created_at = now()`;
    await expect(asB(upsert, [{ id: a[table] }, b[table]])).rejects.toThrow("row-level security");
    const added = { id: randomUUID(), owner_id: agentA };
    await expect(asB(insertCopy(table), [added, b[table]])).rejects.toThrow("row-level security");
    await expect(asB(`update ${table} set owner_id = $1`, [agentA])).rejects.toThrow("row-level security");
  });

  it.each([
    ["policies", "client_id", "clients"],
    ["policies", "insurance_type_id", "insurance_types"],
    ["payments", "policy_id", "policies"],
    ["reminder_logs", "payment_id", "payments"]
  ] as const)("does not let agent B link %s.%s to agent A's %s", async (table, column, target) => {
    const link = { id: randomUUID(), [column]: a[target] };

    await expect(asB(insertCopy(table), [link, b[table]])).rejects.toThrow("foreign key constraint");
    await expect(asB(`update ${table} set ${column} = $1`, [a[target]])).rejects.toThrow("foreign key constraint");
  });

  it("removes only their own records when an agent deletes everything", async () => {
    const asC = requestsAs("authenticated", await createAccount("agent-c@example.test"));
    await addRecords(asC);

    for (const table of TABLES) {
      await asC(`delete from ${table}`);
      expect(await asC(`select id from ${table}`), table).toEqual([]);
      expect(await asB(`select id from ${table}`), table).toEqual([{ id: b[table] }]);
    }
  });

  it("refuses to delete an account that still has records", async () => {
    await expect(db.query("delete from auth.users where id = $1", [agentA])).rejects.toThrow("foreign key constraint");
  });

  it("shows nothing to a token without an account", async () => {
    const nobody = requestsAs("authenticated");

    for (const table of TABLES) {
      expect(await nobody(`select id from ${table}`), table).toEqual([]);
    }
    await expect(nobody("insert into insurance_types (name) values ('Motor')")).rejects.toThrow("row-level security");
  });

  it("reports the tables as protected, also after the files ran a second time", async () => {
    await runInSqlEditor(ACCESS_RULES);
    await runInSqlEditor(PAYMENT_RULES);

    expect(new Set(await accessReport())).toEqual(new Set(["PROTECTED"]));
  });

  it("accepts a payment being marked as paid, and undone", async () => {
    const paid = "update payments set status = 'paid', amount_paid = amount_due, paid_on = '2026-12-22' returning status";
    const undone = "update payments set status = 'pending', amount_paid = 0, paid_on = null returning status";

    expect(await asB(paid)).toEqual([{ status: "paid" }]);
    expect(await asB(undone)).toEqual([{ status: "pending" }]);
  });

  it.each([
    ["payments", "amount_due = -75"],
    ["payments", "amount_due = 0"],
    ["payments", "amount_paid = -1"],
    ["payments", "status = 'overdue'"],
    ["payments", "status = 'paid'"],
    ["payments", "status = 'paid', amount_paid = 12000"],
    ["payments", "status = 'paid', paid_on = '2026-12-22'"],
    ["payments", "amount_due = 'NaN'"],
    ["payments", "amount_paid = 'NaN'"],
    ["payments", "due_date = 'infinity'"],
    ["payments", "status = 'paid', amount_paid = 12000, paid_on = '-infinity'"],
    ["policies", "premium_amount = 0"],
    ["policies", "premium_amount = 'NaN'"],
    ["policies", "due_date = 'infinity'"],
    ["policies", "signed_on = '-infinity'"],
    ["policies", "expires_on = 'infinity'"]
  ])("refuses %s with %s", async (table, values) => {
    await expect(asB(`update ${table} set ${values}`)).rejects.toThrow("violates check constraint");
  });

  it("repairs old payments and keeps the ones it cannot repair", async () => {
    const payments = await asA(
      "select amount_due::int, amount_paid::int, paid_on, status from payments order by due_date"
    );

    expect(payments).toEqual([
      { amount_due: 7000, amount_paid: 7000, paid_on: null, status: "paid" },
      { amount_due: 5000, amount_paid: 0, paid_on: null, status: "pending" },
      { amount_due: -500, amount_paid: 0, paid_on: null, status: "pending" },
      { amount_due: 12000, amount_paid: 0, paid_on: null, status: "pending" }
    ]);
  });
});

describe("the access report", () => {
  it("is not fooled by access rules that let everyone through", async () => {
    await createProject({ open: true });
    for (const table of TABLES) await runInSqlEditor(`alter table ${table} enable row level security`);
    expect(new Set(await accessReport())).toEqual(new Set(["OPEN"]));

    for (const table of TABLES) await runInSqlEditor(`revoke all on ${table} from anon`);
    expect(new Set(await accessReport())).toEqual(new Set(["SHARED"]));
  });
});

describe("a project with existing records and two accounts", () => {
  /** Records, columns, keys, rules and grants: everything the migration could have changed. */
  async function wholeDatabase() {
    const schema = await db.exec(`
      select table_name, column_name, column_default, is_nullable
        from information_schema.columns where table_schema = 'public' order by 1, 2;
      select conname, pg_get_constraintdef(oid)
        from pg_constraint where connamespace = 'public'::regnamespace order by 1;
      select relname, relrowsecurity, relacl::text
        from pg_class where relnamespace = 'public'::regnamespace order by 1;
      select tablename, policyname, qual from pg_policies order by 1, 2;
    `);
    return [schema.map((result) => result.rows), await allRows()];
  }

  const accessRulesFor = (email: string) => `set policydesk.owner_email = '${email}';\n${ACCESS_RULES}`;

  it("stops and changes nothing until it is told whose records they are", async () => {
    await createProject({ open: true });
    const agentB = await createAccount("agent-b@example.test");
    const agentA = await createAccount("agent-a@example.test");
    const records = await addRecords(admin);
    const before = await wholeDatabase();

    await expect(runInSqlEditor(ACCESS_RULES)).rejects.toThrow("5 existing records and 2 user accounts");
    expect(await wholeDatabase()).toEqual(before);

    await expect(runInSqlEditor(accessRulesFor("typo@example.test"))).rejects.toThrow("typo@example.test");
    expect(await wholeDatabase()).toEqual(before);

    await runInSqlEditor(accessRulesFor("Agent-A@example.test"));
    for (const table of TABLES) {
      expect(await requestsAs("authenticated", agentA)(`select id from ${table}`)).toEqual([{ id: records[table] }]);
      expect(await requestsAs("authenticated", agentB)(`select id from ${table}`)).toEqual([]);
    }
  });
});
