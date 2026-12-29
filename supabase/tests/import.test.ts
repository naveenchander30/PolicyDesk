// @vitest-environment node

// The real migration files in a real Postgres: imports, and taking them back.

import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startMessages } from "./message-project";
import type { Run } from "./project";

const { db, publicKey, asA, asB, startOver } = await startMessages({ open: true });
afterAll(() => db.close());

const TABLES = ["clients", "insurance_types", "policies", "payments"];
let asha: string;
beforeEach(async () => { asha = await startOver(); });

const value = async (run: Run, sql: string, params?: unknown[]) => Object.values((await run(sql, params))[0])[0];
const state = (run = asA) => value(run, "select book_state()");
const counts = async () => Promise.all(TABLES.map(async (table) => Number(await value(asA, `select count(*) from ${table}`))));
const importInto = async (run: Run, records: object, id: string = randomUUID(), seen?: unknown) =>
  value(run, "select run_import($1, $2, 'book.xlsx', $3)", [id, seen ?? (await state(run)), records]);

function records(count = 1) {
  const type = randomUUID();
  const clients = Array.from({ length: count }, (_, i) => ({ id: randomUUID(), name: `Client ${i}`, phone: `90000${String(i).padStart(5, "0")}`, email: null, notes: null }));
  const policies = clients.map((client, i) => ({
    id: randomUUID(), client_id: client.id, insurance_type_id: type, policy_number: `P-${i}`, signed_on: null, expires_on: null,
    premium_amount: 1000, frequency: "half_yearly", due_date: "2027-01-31", status: "active"
  }));
  const payments = policies.map((policy) => ({
    id: randomUUID(), policy_id: policy.id, amount_due: 1000, due_date: "2027-01-31", status: "pending", amount_paid: 0, paid_on: null
  }));
  return { insurance_types: [{ id: type, name: "Life" }], clients, policies, payments };
}

describe("run_import", () => {
  it("adds everything once, also when it is sent twice", async () => {
    const id = randomUUID();
    const batch = records(3);
    const before = await state();
    const added = { insurers: 0, insurance_types: 1, clients: 3, policies: 3, payments: 3 };
    expect(await importInto(asA, batch, id, before)).toEqual(added);
    expect(await importInto(asA, batch, id, before)).toEqual(added);
    expect(await counts()).toEqual([4, 1, 3, 3]);
  });

  it("adds nothing when one record is refused", async () => {
    for (const change of [{ amount_due: -1 }, { status: "paid" }, { policy_id: randomUUID() }]) {
      const batch = records(2);
      Object.assign(batch.payments[1], change);
      await expect(importInto(asA, batch)).rejects.toThrow(/constraint/);
      expect(await counts()).toEqual([1, 0, 0, 0]);
      expect(await asA("select id from imports")).toEqual([]);
    }
  });

  it("adds nothing when something was added or deleted since the preview", async () => {
    const seen = await state();
    await asA("insert into clients (name, phone) values ('Dev', '1')");
    expect(await importInto(asA, records(), randomUUID(), seen)).toBeNull();
    const later = await state();
    await asA("delete from clients where name = 'Dev'");
    expect(await importInto(asA, records(), randomUUID(), later)).toBeNull();
    expect(await counts()).toEqual([1, 0, 0, 0]);
  });

  it("cannot add to another agent's records, or in their name", async () => {
    const batch = records();
    Object.assign(batch.policies[0], { client_id: asha });
    await expect(importInto(asB, batch)).rejects.toThrow("foreign key");
    const mine = records();
    Object.assign(mine.clients[0], { owner_id: "00000000-0000-4000-8000-000000000000", import_id: randomUUID() });
    await importInto(asB, mine);
    expect(await counts()).toEqual([1, 0, 0, 0]);
    expect(await asB("select id from clients")).toHaveLength(1);
    await expect(publicKey("select run_import($1, '', '', '{}')", [randomUUID()])).rejects.toThrow("permission denied");
    await expect(asA("select insert_imported('imports', '[{}]', null)")).rejects.toThrow("cannot be imported");
  });

  it("takes 2,000 clients with policies and payments well within the time limit of a request", async () => {
    const times: number[] = [];
    for (const run of [asA, asB]) {
      const batch = records(2000);
      const start = Date.now();
      await importInto(run, batch);
      times.push(Date.now() - start);
    }
    // Supabase stops a request after 8 seconds. Other work on the computer can only make an import slower, so the faster one counts.
    expect(Math.min(...times)).toBeLessThan(5000);
    expect(await counts()).toEqual([2001, 1, 2000, 2000]);
  }, 60_000);
});

describe("undo_import", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const undo = (accept: unknown = null, run = asA) => value(run, "select undo_import($1, $2)", [id, accept]);
  const none = { changed_clients: 0, changed_policies: 0, changed_payments: 0, added_policies: 0, added_payments: 0, reminders: 0, permissions: 0, commission_rates: 0 };
  let batch: ReturnType<typeof records>;
  beforeEach(async () => { batch = records(2); await importInto(asA, batch, id); });

  it("takes back imported insurers, except those that are in use by now", async () => {
    const [unused, used] = [randomUUID(), randomUUID()];
    const second = "22222222-2222-4222-8222-222222222222";
    const more = { insurers: [{ id: unused, name: "Acme" }, { id: used, name: "Bharat" }] };
    expect(await importInto(asA, more, second)).toMatchObject({ insurers: 2, clients: 0 });
    await asA("insert into commission_rates (insurer_id, first_year_rate, renewal_rate) values ($1, 5, 5)", [used]);
    expect(await value(asA, "select undo_import($1)", [second])).toBeNull();
    expect(await asA("select name from insurers")).toEqual([{ name: "Bharat" }]);
  });

  it("takes back exactly what was imported", async () => {
    expect(await undo()).toBeNull();
    expect(await counts()).toEqual([1, 0, 0, 0]);
    expect(await asA("select undone_at is not null as undone from imports")).toEqual([{ undone: true }]);
    await expect(undo()).rejects.toThrow("already undone");
  });

  it("does not say that an import is there when it was taken back since", async () => {
    await undo();
    expect(await importInto(asA, batch, id)).toBeNull();
    expect(await counts()).toEqual([1, 0, 0, 0]);
    expect(await importInto(asA, batch)).toMatchObject({ clients: 2 });
  });

  it("asks first when commission rates would be lost", async () => {
    const insurer = await value(asA, "insert into insurers (name) values ('Acme') returning id");
    const rate = "insert into commission_rates (insurer_id, insurance_type_id, policy_id, first_year_rate, renewal_rate) values ($1, $2, $3, 5, 5)";
    await asA(rate, [null, null, batch.policies[0].id]);
    await asA(rate, [insurer, batch.insurance_types[0].id, null]);
    // This one stays.
    await asA(rate, [insurer, null, null]);
    expect(await undo()).toEqual({ ...none, commission_rates: 2 });
    // The type stays as well when another policy uses it, and then its rate does.
    await asA("insert into policies (client_id, insurance_type_id) values ($1, $2)", [asha, batch.insurance_types[0].id]);
    expect(await undo()).toEqual({ ...none, commission_rates: 1 });
    expect(await undo({ ...none, commission_rates: 1 })).toBeNull();
    expect(await asA("select 1 from commission_rates")).toHaveLength(2);
  });

  it("keeps a type that another policy uses by now", async () => {
    await asA("insert into policies (client_id, insurance_type_id) values ($1, $2)", [asha, batch.insurance_types[0].id]);
    expect(await undo()).toBeNull();
    expect(await counts()).toEqual([1, 1, 1, 0]);
  });

  it.each([
    ["changed_clients", "update clients set notes = 'x' where import_id is not null and name = 'Client 0'"],
    ["changed_policies", "update policies set premium_amount = 5 where policy_number = 'P-0'"],
    ["changed_payments", "update payments set status = 'paid', amount_paid = 1000, paid_on = '2026-12-28' where policy_id = (select id from policies where policy_number = 'P-0')"],
    ["added_payments", "insert into payments (policy_id, amount_due) select id, 5 from policies where policy_number = 'P-0'"],
    ["added_policies", "insert into policies (client_id, insurance_type_id) select client_id, insurance_type_id from policies where policy_number = 'P-0'"],
    ["reminders", "insert into reminder_logs (payment_id) select id from payments limit 1"],
    ["permissions", "insert into message_permissions (client_id, allowed, source) select id, true, 'form' from clients where name = 'Client 0'"]
  ])("asks first when work would be lost: %s", async (what, change) => {
    await asA(change);
    const before = await counts();
    const lost = { ...none, [what]: 1 };
    expect(await undo()).toEqual(lost);
    expect(await undo({ ...none, [what]: 2 })).toEqual(lost);
    expect(await counts()).toEqual(before);
    expect(await undo(lost)).toBeNull();
    expect(await counts()).toEqual([1, 0, 0, 0]);
  });

  it("is not possible for another agent, who does not even see it", async () => {
    await expect(undo(null, asB)).rejects.toThrow("does not exist");
    expect(await asB("select id from imports")).toEqual([]);
    await asB("update imports set undone_at = now()");
    await asB("delete from imports");
    expect(await asA("select undone_at from imports")).toEqual([{ undone_at: null }]);
    await expect(asB("insert into clients (name, phone, import_id) values ('x', '1', $1)", [id])).rejects.toThrow("foreign key");
  });
});

it("notes when an agent changes a client, and not when nothing changes", async () => {
  await asA("update clients set name = name");
  expect(await asA("select changed_at from clients")).toEqual([{ changed_at: null }]);
  await asA("update clients set name = 'Asha Rao'");
  expect((await asA("select changed_at from clients"))[0].changed_at).toBeInstanceOf(Date);
});
