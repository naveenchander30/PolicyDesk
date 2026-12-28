// @vitest-environment node

// The real migration files in a real Postgres: correcting and deleting records.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { message, PHONE, startMessages } from "./message-project";
import type { Run } from "./project";

const { db, publicKey, asA, asB, agentA, connect, deliver, startOver } = await startMessages({ open: true });
afterAll(() => db.close());

let asha: string;
let policy: string;
let payment: string;

const one = async (run: Run, sql: string, params?: unknown[]) => (await run(sql, params))[0];
const contents = async (id = asha) => (await one(asA, "select client_contents($1) as c", [id])).c;
const remove = async (id: string, seen: unknown) => (await one(asA, "select delete_client($1, $2) as c", [id, seen])).c;
const history = () => asA("select action, before->>'amount_due' as before, after->>'amount_due' as after from payment_history order by happened_at");
const permissionOf = async (id: string) => (await one(asA, "select allowed from client_permissions where client_id = $1", [id]))?.allowed;

beforeEach(async () => {
  asha = await startOver();
  const type = await one(asA, "insert into insurance_types (name) values ('Motor') returning id");
  policy = (await one(asA, "insert into policies (client_id, insurance_type_id) values ($1, $2) returning id", [asha, type.id])).id as string;
  payment = (await one(asA, "insert into payments (policy_id, amount_due, due_date) values ($1, 1200, '2026-12-01') returning id", [policy])).id as string;
});

describe("payments", () => {
  it("writes down each change and nothing else", async () => {
    await asA("update payments set amount_due = 1300 where id = $1", [payment]);
    await asA("update payments set amount_due = 1300 where id = $1", [payment]);
    expect(await history()).toEqual([{ action: "changed", before: "1200.00", after: "1300.00" }]);
  });

  it("brings a deleted payment back with its reminders, once", async () => {
    await asA("insert into reminder_logs (payment_id, status, created_at) values ($1, 'sent', '2026-12-20')", [payment]);
    const before = [await asA("select * from payments"), await asA("select * from reminder_logs")];
    await asA("delete from payments where id = $1", [payment]);
    expect(await asA("select id from payments")).toEqual([]);

    expect(await one(asB, "select restore_payment($1) as r", [payment])).toEqual({ r: false });
    expect(await one(asA, "select restore_payment($1) as r", [payment])).toEqual({ r: true });
    expect(await one(asA, "select restore_payment($1) as r", [payment])).toEqual({ r: false });
    expect([await asA("select * from payments"), await asA("select * from reminder_logs")]).toEqual(before);
    expect((await history()).map((h) => h.action)).toEqual(["deleted", "restored"]);
  });

  it("keeps a reminder whose conversation was deleted before the payment came back", async () => {
    const talk = await one(asA, "insert into conversations (contact_phone) values ($1) returning id", [PHONE]);
    const sent = await one(asA, "insert into messages (conversation_id, direction, status) values ($1, 'out', 'sent') returning id", [talk.id]);
    await asA("insert into reminder_logs (payment_id, status, message_id) values ($1, 'sent', $2)", [payment, sent.id]);
    await asA("delete from payments where id = $1", [payment]);
    await asA("delete from conversations");
    expect(await one(asA, "select restore_payment($1) as r", [payment])).toEqual({ r: true });
    expect(await asA("select status, message_id from reminder_logs")).toEqual([{ status: "sent", message_id: null }]);
  });

  it("does not bring a payment back to a policy that is gone", async () => {
    await asA("delete from payments where id = $1", [payment]);
    await asA("delete from policies");
    expect(await one(asA, "select restore_payment($1) as r", [payment])).toEqual({ r: false });
    expect(await history()).toEqual([]);
  });

  describe("from before the rules: paid, without the day", () => {
    const facts = { amount_due: 1200, due_date: "2026-12-01", status: "paid", amount_paid: 1200, paid_on: null as string | null };
    const undo = async (seen: object, run: Run = asA) => (await one(run, "select undo_payment_change($1, $2) as r", [payment, seen])).r;
    const now = async () => (await one(asA, "select payment_facts(to_jsonb(p)) as f from payments p")).f;
    beforeEach(async () => {
      await db.exec(`
        alter table payments drop constraint payments_paid_has_amount_and_date;
        update payments set status = 'paid', amount_paid = 1200;
        delete from payment_history;
        alter table payments add constraint payments_paid_has_amount_and_date
          check (is_from_before or (status <> 'paid' or (coalesce(amount_paid, 0) > 0 and paid_on is not null))) not valid;
      `);
    });

    it("comes back when it was deleted", async () => {
      await asA("delete from payments");
      expect(await one(asB, "select restore_payment($1) as r", [payment])).toEqual({ r: false });
      expect(await one(asA, "select restore_payment($1) as r", [payment])).toEqual({ r: true });
      expect(await now()).toEqual(facts);
    });

    it("can be corrected, and the correction taken back", async () => {
      await asA("update payments set paid_on = '2026-12-02'");
      const corrected = { ...facts, paid_on: "2026-12-02" };
      expect(await undo(corrected, asB)).toBe(false);
      expect(await undo(facts)).toBe(false);
      await expect(undo(corrected, publicKey)).rejects.toThrow("permission denied");
      expect(await now()).toEqual(corrected);
      expect(await undo(corrected)).toBe(true);
      expect(await now()).toEqual(facts);
      // And that as well.
      expect(await undo(facts)).toBe(true);
      expect(await now()).toEqual(corrected);
    });

    it("does not let an agent leave out the day", async () => {
      await asA("delete from payments");
      await asA("select restore_payment($1)", [payment]);
      expect(await asA("select is_from_before from payments")).toEqual([{ is_from_before: true }]);
      const missing = "payments_paid_has_amount_and_date";
      await expect(asA("update payments set amount_paid = 5, is_from_before = true")).rejects.toThrow(missing);
      await expect(asA(
        "insert into payments (policy_id, amount_due, amount_paid, status, is_from_before) values ($1, 1, 1, 'paid', true)", [policy]
      )).rejects.toThrow(missing);
      await asA("update payments set paid_on = '2026-12-02'");
      expect(await asA("select is_from_before from payments")).toEqual([{ is_from_before: false }]);
    });
  });

  it("takes back only the last change, and only while nothing else changed", async () => {
    const facts = { amount_due: 1200, due_date: "2026-12-01", status: "pending", amount_paid: 0, paid_on: null };
    const undo = async (seen: object) => (await one(asA, "select undo_payment_change($1, $2) as r", [payment, seen])).r;
    expect(await undo(facts)).toBe(false);
    await asA("update payments set amount_due = 1300");
    await asA("update payments set amount_due = 1400");
    expect(await undo({ ...facts, amount_due: 1300 })).toBe(false);
    expect(await undo({ ...facts, amount_due: 1400 })).toBe(true);
    expect(await asA("select amount_due::int from payments")).toEqual([{ amount_due: 1300 }]);
    await asA("delete from payments");
    expect(await undo({ ...facts, amount_due: 1300 })).toBe(false);
  });

  it("lets nobody change what happened", async () => {
    await asA("update payments set amount_due = 1");
    for (const run of [asA, asB, publicKey]) {
      await expect(run("update payment_history set action = 'restored'")).rejects.toThrow("permission denied");
      await expect(run("delete from payment_history")).rejects.toThrow("permission denied");
      await expect(run("insert into payment_history (owner_id) values ($1)", [agentA])).rejects.toThrow("permission denied");
    }
    expect(await asB("select id from payment_history")).toEqual([]);
    await expect(publicKey("select id from payment_history")).rejects.toThrow("permission denied");
  });
});

describe("deleting a client", () => {
  it("shows what goes, and deletes exactly that", async () => {
    await asA("insert into payments (policy_id, amount_due, amount_paid, paid_on, status) values ($1, 700, 650, '2026-12-02', 'paid')", [policy]);
    const seen = await contents();
    expect(seen).toEqual({ policies: 1, payments: 2, unpaid: 1, owed: 1200, received: 650, reminders: 0, permissions: 0, files: 0 });
    expect(await remove(asha, seen)).toBeNull();
    for (const table of ["clients", "policies", "payments", "payment_history"]) expect(await asA(`select id from ${table}`), table).toEqual([]);
  });

  it("counts a client without policies, and knows when there is no client", async () => {
    await asA("delete from policies");
    expect(await contents()).toMatchObject({ policies: 0, payments: 0, owed: 0 });
    expect(await contents(policy)).toBeNull();
  });

  it("stops when something was added since", async () => {
    const seen = await contents();
    await asA("insert into payments (policy_id, amount_due) values ($1, 5)", [policy]);
    expect(await remove(asha, seen)).toMatchObject({ payments: 2, owed: 1205 });
    expect(await asA("select id from clients")).toHaveLength(1);
  });

  it("is not possible for another agent", async () => {
    const seen = await contents();
    expect(await one(asB, "select client_contents($1) as c", [asha])).toEqual({ c: null });
    await expect(asB("select delete_client($1, $2)", [asha, seen])).rejects.toThrow("does not exist");
    await expect(publicKey("select delete_client($1, $2)", [asha, seen])).rejects.toThrow("permission denied");
    expect(await asA("select id from clients")).toHaveLength(1);
  });

  it("keeps a stop that was only recorded for the client, for the number", async () => {
    await asA("insert into message_permissions (client_id, allowed, source, note) values ($1, false, 'phone_call', 'Is ill')", [asha]);
    await asA("delete from clients");
    expect(await asA("select contact_phone, allowed, source, note from message_permissions")).toEqual([
      { contact_phone: PHONE, allowed: false, source: "phone_call", note: null }
    ]);
    const back = await one(asA, "insert into clients (name, phone) values ('Asha again', '098765-43210') returning id");
    expect(await permissionOf(back.id as string)).toBe(false);
  });

  it("keeps a stop from a message, and does not turn a later yes into a stop", async () => {
    await connect(asA, "a");
    await deliver("a", [message({ body: "STOP", allowed: false })]);
    await asA("delete from clients");
    const back = await one(asA, "insert into clients (name, phone) values ('Asha', '9876543210') returning id");
    expect(await permissionOf(back.id as string)).toBe(false);

    await asA("insert into message_permissions (client_id, allowed, source) values ($1, true, 'in_person')", [back.id]);
    await asA("delete from clients");
    const rows = await asA("select allowed from message_permissions where client_id is null and contact_phone = $1", [PHONE]);
    expect(rows).toEqual([{ allowed: false }]);
  });

  it("keeps the stop for former numbers and for numbers that WhatsApp cannot use as they were typed", async () => {
    await asA("insert into message_permissions (client_id, allowed, source) values ($1, false, 'phone_call')", [asha]);
    await asA("update clients set phone = '98450 12345'");
    await asA("update clients set phone = '98450 12346 / 98450 12347'");
    await asA("delete from clients");
    const stopped = (await asA("select contact_phone as p from message_permissions where not allowed order by 1")).map(({ p }) => p);
    expect(stopped).toEqual([PHONE, "+919845012345", "+919845012346", "+919845012347"].sort());
  });

  it("does not stop another client who has a former number by now", async () => {
    await asA("insert into message_permissions (client_id, allowed, source) values ($1, false, 'phone_call')", [asha]);
    await asA("update clients set phone = '9845012345'");
    const dev = await one(asA, "insert into clients (name, phone) values ('Dev', '9876543210') returning id");
    await asA("delete from clients where id = $1", [asha]);
    expect(await asA("select contact_phone from message_permissions")).toEqual([{ contact_phone: "+919845012345" }]);
    expect(await permissionOf(dev.id as string)).not.toBe(false);
  });

  it("keeps the stop for a linked conversation without a phone number", async () => {
    await asA("insert into conversations (contact_user_id, client_id) values ('user-1', $1)", [asha]);
    await asA("insert into message_permissions (client_id, allowed, source) values ($1, false, 'other')", [asha]);
    await asA("delete from clients");
    expect(await asA("select contact_phone, contact_user_id from message_permissions order by contact_phone")).toEqual([
      { contact_phone: PHONE, contact_user_id: null },
      { contact_phone: null, contact_user_id: "user-1" }
    ]);
    expect(await asA("select allowed from conversation_permissions")).toEqual([{ allowed: false }]);
  });
});
