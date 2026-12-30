// @vitest-environment node

// The real migration files in a real Postgres: instalments that create themselves, and renewals.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startMessages } from "./message-project";
import type { Row, Run } from "./project";

const { db, publicKey, asA, asB, admin, runInSqlEditor, startOver } = await startMessages({ open: true });
afterAll(() => db.close());

let asha: string;
let type: string;

const one = async (run: Run, sql: string, params?: unknown[]) => (await run(sql, params))[0];
const today = (day: string) => db.exec(`set policydesk.today = '${day}'`);
const ensure = async (run: Run = asA) => (await one(run, "select ensure_instalments() as n")).n;

async function addPolicy(facts: Row, run: Run = asA) {
  const row: Row = { client_id: asha, insurance_type_id: type, premium_amount: 1000, frequency: "monthly", auto_instalments: true, ...facts };
  const columns = Object.keys(row);
  const { id } = await one(run,
    `insert into policies (${columns}) values (${columns.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(row));
  return id as string;
}
const change = (id: string, sql: string) => asA(`update policies set ${sql} where id = $1`, [id]);
const pay = (day: string) =>
  asA("update payments set status = 'paid', amount_paid = amount_due, paid_on = due_date where due_date = $1", [day]);
/** Due days, with the amount where it is not 1000 and a star where it is paid. */
const days = async (id: string) =>
  (await asA("select due_date::text as day, amount_due::int as amount, status from payments where policy_id = $1 order by due_date", [id])).map(
    ({ day, amount, status }) => `${day}${amount === 1000 ? "" : ` ${amount}`}${status === "paid" ? "*" : ""}`
  );
const preview = async (policy: Row) => (await one(asA, "select preview_instalments($1) as p", [policy])).p as Record<string, unknown>;

beforeEach(async () => {
  await today("2026-12-28");
  asha = await startOver();
  type = (await one(asA, "insert into insurance_types (name) values ('Motor') returning id")).id as string;
});

describe("the days of a schedule", () => {
  const schedule = async (first: string, day: number, frequency: string, count: number) => {
    const result: string[] = [];
    let from = first;
    while (result.length < count) {
      const { d, next } = await one(asA, "select d::text, (d + 1)::text as next from instalment_day($1, $2, $3, $4) d", [first, day, frequency, from]);
      result.push(d as string);
      from = next as string;
    }
    return result.join(" ");
  };

  it.each([
    ["2027-01-31", 31, "monthly", "2027-01-31 2027-02-28 2027-03-31 2027-04-30 2027-05-31"],
    ["2027-12-30", 30, "monthly", "2027-12-30 2028-01-30 2028-02-29 2028-03-30"],
    ["2026-11-30", 30, "quarterly", "2026-11-30 2027-02-28 2027-05-30 2027-08-30"],
    ["2026-08-31", 31, "half_yearly", "2026-08-31 2027-02-28 2027-08-31 2028-02-29"],
    ["2024-02-29", 29, "yearly", "2024-02-29 2025-02-28 2026-02-28 2027-02-28 2028-02-29"],
    ["2027-02-28", 31, "monthly", "2027-02-28 2027-03-31 2027-04-30"]
  ])("counts from %s, day %i, %s", async (first, day, frequency, expected) => {
    expect(await schedule(first, day, frequency, expected.split(" ").length)).toBe(expected);
  });

  it("finds the same day from wherever it looks", async () => {
    const iso = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
    for (const [first, day] of [["2026-01-31", 31], ["2026-01-01", 1], ["2024-02-29", 29], ["2026-02-28", 30]] as const) {
      for (const [frequency, step] of [["monthly", 1], ["quarterly", 3], ["half_yearly", 6], ["yearly", 12]] as const) {
        const [year, month] = first.split("-").map(Number);
        const list = Array.from({ length: 90 / step + 1 }, (_, k) => {
          const last = new Date(Date.UTC(year, month + k * step, 0)).getUTCDate();
          return iso(year, month - 1 + k * step, Math.min(day, last));
        });
        const found = await asA(`select g::date::text as from_day, instalment_day($1, $2, $3, g::date)::text as day
          from generate_series(date '2026-01-01', date '2028-12-31', '1 day') g`, [first, day, frequency]);
        expect(found).toHaveLength(1096);
        for (const { from_day, day: answer } of found) {
          expect(answer, `${frequency} since ${first}, from ${from_day}`).toBe(list.find((d) => d >= (from_day as string)));
        }
      }
    }
    // Sixteen questions of three years each take longer than the usual limit on a busy computer.
  }, 30_000);
});

describe("creating instalments", () => {
  it("creates what is due and the next 60 days, and goes on from there, once", async () => {
    const id = await addPolicy({ due_date: "2026-11-30" });
    expect(await days(id)).toEqual(["2026-11-30", "2026-12-30", "2027-01-30"]);
    expect(await ensure()).toBe(0);
    await today("2027-01-05");
    expect(await ensure()).toBe(1);
    expect(await ensure()).toBe(0);
    expect(await days(id)).toEqual(["2026-11-30", "2026-12-30", "2027-01-30", "2027-02-28"]);
    await today("2027-04-10");
    expect(await ensure()).toBe(3);
    expect((await days(id)).slice(-3)).toEqual(["2027-03-30", "2027-04-30", "2027-05-30"]);
  });

  it("creates many in parts for an agent, and all at once at night", async () => {
    await asA(`insert into policies (client_id, insurance_type_id, premium_amount, frequency, due_date, auto_instalments)
      select $1, $2, 1000, 'monthly', '2027-01-05', true from generate_series(1, 310)`, [asha, type]);
    await today("2027-01-10");
    expect([await ensure(), await ensure(), await ensure()]).toEqual([300, 10, 0]);
    await today("2027-02-10");
    expect(await ensure(admin)).toBe(310);
  }, 30_000);

  it("creates one payment for a single premium", async () => {
    const id = await addPolicy({ frequency: "single", due_date: "2026-12-30" });
    await today("2028-01-01");
    expect(await ensure()).toBe(0);
    expect(await days(id)).toEqual(["2026-12-30"]);
  });

  it("stops before the policy ends, and after the last premium", async () => {
    expect(await days(await addPolicy({ due_date: "2026-12-05", expires_on: "2027-02-05" }))).toEqual(["2026-12-05", "2027-01-05"]);
    const id = await addPolicy({ due_date: "2026-12-05", expires_on: "2040-01-01", last_premium_on: "2027-01-05" });
    expect(await days(id)).toEqual(["2026-12-05", "2027-01-05"]);
    await today("2028-01-01");
    expect(await ensure()).toBe(0);
  });

  it("goes on without a gap when the end is moved later, and takes back what is after an earlier end", async () => {
    const id = await addPolicy({ due_date: "2026-12-05", expires_on: "2027-01-05" });
    expect(await days(id)).toEqual(["2026-12-05"]);
    await today("2027-03-20");
    await ensure();
    await change(id, "expires_on = '2028-01-05'");
    expect(await days(id)).toEqual(["2026-12-05", "2027-01-05", "2027-02-05", "2027-03-05", "2027-04-05", "2027-05-05"]);
    await change(id, "expires_on = '2027-04-30'");
    expect((await days(id)).at(-1)).toBe("2027-04-05");
  });

  it("does not double payments that the agent made", async () => {
    const id = await addPolicy({ auto_instalments: false, due_date: "2026-12-05" });
    expect(await days(id)).toEqual([]);
    await asA("insert into payments (policy_id, amount_due, due_date) values ($1, 1000, '2026-12-08'), ($1, 77, '2027-01-20')", [id]);
    await change(id, "auto_instalments = true");
    expect(await days(id)).toEqual(["2026-12-08", "2027-01-05", "2027-01-20 77", "2027-02-05"]);
    // They stay when it is switched off again.
    await change(id, "auto_instalments = false");
    expect(await days(id)).toEqual(["2026-12-08", "2027-01-20 77"]);
    await change(id, "auto_instalments = true");
    expect(await days(id)).toEqual(["2026-12-08", "2027-01-05", "2027-01-20 77", "2027-02-05"]);
  });

  it("does not take a payment with another amount for a premium, but mentions it", async () => {
    const id = await addPolicy({ auto_instalments: false, due_date: "2026-12-05", premium_amount: 50000 });
    await asA("insert into payments (policy_id, amount_due, due_date) values ($1, 250, '2026-12-07'), ($1, 49999.99, '2027-01-20')", [id]);
    expect(await preview({ id, auto_instalments: true })).toMatchObject({
      added: [{ due_date: "2026-12-05", amount_due: 50000 }, { due_date: "2027-01-05" }, { due_date: "2027-02-05" }],
      counted: [], near: [{ due_date: "2026-12-07", amount_due: 250 }]
    });
    await change(id, "auto_instalments = true");
    expect(await days(id)).toContain("2026-12-05 50000");
    // One that has its instalment already is not mentioned again.
    expect((await preview({ id, premium_amount: 50000 })).near).toEqual([]);
  });

  it("does not bring back an instalment that the agent deleted or moved", async () => {
    const id = await addPolicy({ due_date: "2026-12-05" });
    await asA("delete from payments where due_date = '2026-12-05'");
    await asA("update payments set due_date = '2027-01-25' where due_date = '2027-01-05'");
    await today("2027-01-10");
    await ensure();
    expect(await days(id)).toEqual(["2027-01-25", "2027-02-05", "2027-03-05"]);
  });

  it("refuses an incomplete policy and an endless past", async () => {
    await expect(addPolicy({})).rejects.toThrow("policies_instalments_are_complete");
    await expect(addPolicy({ due_date: "2010-01-01" })).rejects.toThrow("more than 120 instalments");
    expect(await asA("select id from policies")).toEqual([]);
  });
});

describe("changing a policy", () => {
  it("uses a new premium only for what is still to come and was not changed by hand", async () => {
    const id = await addPolicy({ due_date: "2026-11-28" });
    await today("2026-12-01");
    await ensure();
    expect(await days(id)).toEqual(["2026-11-28", "2026-12-28", "2027-01-28"]);
    await asA("update payments set amount_due = 1234 where due_date = '2027-01-28'");
    await change(id, "premium_amount = 1500");
    expect(await days(id)).toEqual(["2026-11-28", "2026-12-28 1500", "2027-01-28 1234"]);
    await pay("2026-12-28");
    await change(id, "premium_amount = 1600");
    expect(await days(id)).toEqual(["2026-11-28", "2026-12-28 1500*", "2027-01-28 1234"]);
  });

  it("begins a new frequency with the next premium that is not paid", async () => {
    const id = await addPolicy({ due_date: "2026-10-31" });
    await pay("2026-12-31");
    expect(await days(id)).toEqual(["2026-10-31", "2026-11-30", "2026-12-31*", "2027-01-31"]);
    await change(id, "frequency = 'quarterly', premium_amount = 3000");
    expect(await days(id)).toEqual(["2026-10-31", "2026-11-30", "2026-12-31*", "2027-01-31 3000"]);
    await today("2027-07-01");
    await ensure();
    expect((await days(id)).slice(-2)).toEqual(["2027-04-30 3000", "2027-07-31 3000"]);
    expect(await one(asA, "select due_date::text from policies")).toEqual({ due_date: "2027-01-31" });
  });

  it("goes from yearly to monthly only when the paid year is over", async () => {
    const id = await addPolicy({ due_date: "2026-04-01", frequency: "yearly" });
    await change(id, "frequency = 'monthly'");
    expect(await days(id)).toEqual(["2026-04-01"]);
    await today("2027-03-01");
    await ensure();
    expect(await days(id)).toEqual(["2026-04-01", "2027-04-01"]);
  });

  it("moves the first day without asking twice for the same time", async () => {
    const id = await addPolicy({ due_date: "2026-10-05" });
    await change(id, "due_date = '2026-10-20'");
    expect(await days(id)).toEqual(["2026-10-05", "2026-11-05", "2026-12-05", "2027-01-20", "2027-02-20"]);
    // A first day that was typed wrongly, before anything was due.
    const other = await addPolicy({ due_date: "2027-01-15" });
    await change(other, "due_date = '2026-11-15'");
    expect(await days(other)).toEqual(["2026-11-15", "2026-12-15", "2027-01-15", "2027-02-15"]);
  });

  it("does nothing when the policy is saved as it is, or when other details change", async () => {
    const id = await addPolicy({ due_date: "2026-12-05" });
    const before = await asA("select * from payments order by due_date");
    await change(id, "policy_number = 'X', premium_amount = 1000, frequency = 'monthly', due_date = '2026-12-05', status = 'active'");
    expect(await asA("select * from payments order by due_date")).toEqual(before);
    expect(await asA("select action from payment_history")).toEqual([]);
  });

  it("asks for nothing more while the policy is inactive, but keeps what was already due", async () => {
    const id = await addPolicy({ due_date: "2026-12-05" });
    await change(id, "status = 'inactive'");
    await today("2027-01-10");
    await ensure();
    expect(await days(id)).toEqual(["2026-12-05"]);
    await change(id, "status = 'active'");
    expect(await days(id)).toEqual(["2026-12-05", "2027-02-05", "2027-03-05"]);
  });

  it.each(["status = 'inactive'", "auto_instalments = false"])("goes on from the day that it is resumed after %s", async (pause) => {
    const id = await addPolicy({ due_date: "2026-01-05" });
    await asA("delete from payments where due_date < '2026-12-05'");
    await change(id, pause);
    expect(await days(id)).toEqual(["2026-12-05"]);
    await today("2027-06-05");
    const resume = { id, status: "active", auto_instalments: true };
    const paused = ["2027-01-05", "2027-02-05", "2027-03-05", "2027-04-05", "2027-05-05"];
    // The instalment of the day itself is still asked for.
    expect(await preview(resume)).toMatchObject({
      added: [{ due_date: "2027-06-05" }, { due_date: "2027-07-05" }], missed: paused.map((due_date) => ({ due_date, amount_due: 1000 }))
    });
    await change(id, "status = 'active', auto_instalments = true");
    expect(await days(id)).toEqual(["2026-12-05", "2027-06-05", "2027-07-05"]);
    expect(await ensure()).toBe(0);

    // Only when the agent chooses them, and once.
    const addMissed = async (run: Run = asA) => (await one(run, "select add_missed_instalments($1) as n", [id])).n;
    expect(await addMissed(asB)).toBe(0);
    await expect(publicKey("select add_missed_instalments($1)", [id])).rejects.toThrow("permission denied");
    expect(await addMissed()).toBe(5);
    expect(await addMissed()).toBe(0);
    expect(await days(id)).toEqual(["2026-12-05", ...paused, "2027-06-05", "2027-07-05"]);
    expect((await preview(resume)).missed).toEqual([]);
  });

  it("asks from the first due date when it is switched on for the first time", async () => {
    const id = await addPolicy({ due_date: "2026-11-05", auto_instalments: false, status: "inactive" });
    await change(id, "status = 'active'");
    expect(await days(id)).toEqual([]);
    await change(id, "auto_instalments = true");
    expect(await days(id)).toEqual(["2026-11-05", "2026-12-05", "2027-01-05", "2027-02-05"]);
  });

  it("says beforehand what a change would do, and changes nothing", async () => {
    const id = await addPolicy({ due_date: "2026-12-05" });
    await asA("insert into payments (policy_id, amount_due, due_date) values ($1, 5, '2027-02-03')", [id]);
    const before = [await asA("select * from payments order by id"), await asA("select * from policies"), await asA("select * from payment_history")];
    expect(await preview({ id, premium_amount: 1100 })).toMatchObject({
      added: [], removed: [], changed: [{ due_date: "2027-01-05", amount_due: 1100 }, { due_date: "2027-02-05", amount_due: 1100 }], next_day: "2027-03-05"
    });
    expect(await preview({ id, frequency: "yearly" })).toMatchObject({
      added: [{ due_date: "2027-01-05" }], removed: [{ due_date: "2027-01-05" }, { due_date: "2027-02-05" }]
    });
    const fresh = { client_id: asha, insurance_type_id: type, premium_amount: 9, frequency: "yearly", due_date: "2025-01-10", auto_instalments: true };
    expect(await preview(fresh)).toMatchObject({ added: [{ due_date: "2025-01-10" }, { due_date: "2026-01-10" }, { due_date: "2027-01-10" }], next_day: "2028-01-10" });
    expect(await preview({ ...fresh, frequency: "single", expires_on: "2030-01-01" })).toMatchObject({ added: [{ due_date: "2025-01-10" }], next_day: null });
    expect([await asA("select * from payments order by id"), await asA("select * from policies"), await asA("select * from payment_history")]).toEqual(before);
  });

  it("names the agent's own payments that count as an instalment", async () => {
    const id = await addPolicy({ auto_instalments: false, due_date: "2026-12-05" });
    await asA("insert into payments (policy_id, amount_due, due_date) values ($1, 1000, '2026-12-08'), ($1, 950, '2027-01-07')", [id]);
    expect((await preview({ id, auto_instalments: true })).counted).toEqual([{ due_date: "2026-12-08", amount_due: 1000 }]);
  });
});

describe("other records", () => {
  it("does not take automatic instalments for work that an undone import would lose", async () => {
    const batch = "10000000-0000-4000-8000-000000000001";
    const [client, kind, policy] = ["2", "3", "4"].map((n) => `${n}0000000-0000-4000-8000-000000000001`);
    const { s } = await one(asA, "select book_state() as s");
    await asA("select run_import($1, $2, 'x.csv', $3)", [batch, s, {
      clients: [{ id: client, name: "Bela", phone: "1" }], insurance_types: [{ id: kind, name: "Life" }],
      policies: [{ id: policy, client_id: client, insurance_type_id: kind, premium_amount: 5, frequency: "monthly", due_date: "2026-12-05" }], payments: []
    }]);
    const work = async () => (await one(asA, "select work_since_import($1) as w", [batch])).w as Record<string, number>;
    await change(policy, "auto_instalments = true");
    await today("2027-01-04");
    await ensure();
    expect(Object.values(await work()).every((n) => n === 0)).toBe(true);
    // The agent changed the policy. That its instalments followed is not one more change.
    await change(policy, "premium_amount = 6");
    expect(await days(policy)).toContain("2027-01-05 6");
    expect(await work()).toMatchObject({ added_payments: 0, changed_policies: 1 });
    await pay("2026-12-05");
    expect((await one(asA, "select undo_import($1) as lost", [batch])).lost).toMatchObject({ added_payments: 1 });
  });

  it("keeps policies from before as they are, also when the migration runs again", async () => {
    const id = await addPolicy({ due_date: "2026-12-05" });
    const old = await addPolicy({ due_date: "2020-01-05", auto_instalments: false });
    const { MIGRATIONS } = await import("./project");
    const before = [await asA("select * from payments order by id"), await asA("select * from policies order by id")];
    for (const file of MIGRATIONS.slice(1)) await runInSqlEditor(file);
    expect([await asA("select * from payments order by id"), await asA("select * from policies order by id")]).toEqual(before);
    expect(await days(old)).toEqual([]);
    expect(await days(id)).toHaveLength(3);
  });

  it("works for one agent only, and for everyone at night", async () => {
    const id = await addPolicy({ due_date: "2026-12-05" });
    await today("2027-01-10");
    expect(await ensure(asB)).toBe(0);
    expect((await one(asB, "select create_instalments($1) as n", [id])).n).toBe(0);
    await expect(publicKey("select ensure_instalments()")).rejects.toThrow("permission denied");
    await expect(asB("select preview_instalments($1)", [{ id, premium_amount: 5 }])).rejects.toThrow();
    // The nightly run belongs to no agent.
    expect(await ensure(admin)).toBe(1);
    expect(await asA("select count(distinct owner_id)::int as owners, count(*)::int as n from payments")).toEqual([{ owners: 1, n: 4 }]);
  });
});

describe("the nightly run", () => {
  it("goes on after a policy that cannot be worked out", async () => {
    const good = await addPolicy({ due_date: "2026-12-05" });
    const bad = await addPolicy({ due_date: "2026-12-05", policy_number: "BAD" });
    const other = await addPolicy({ due_date: "2026-12-05" });
    await db.exec(`
      create function pg_temp.fail() returns trigger language plpgsql as $$ begin raise exception 'broken'; end $$;
      create trigger broken before insert on payments for each row when (new.policy_id = '${bad}') execute function pg_temp.fail();
    `);
    try {
      await today("2027-01-10");
      expect(await ensure(admin)).toBe(2);
      expect([await days(good), await days(bad), await days(other)].map((list) => list.length)).toEqual([4, 3, 4]);
      await expect(ensure()).rejects.toThrow("broken");
    } finally {
      await db.exec("drop trigger broken on payments");
    }
  });
});

describe("renewals", () => {
  const open = async (run: Run = asA) => (await run("select policy_number from open_renewals('2026-12-01', '2027-01-31')")).map((r) => r.policy_number);
  const end = { auto_instalments: false, expires_on: "2027-01-10" };

  it("lists what ends, until it is renewed, closed or moved", async () => {
    const id = await addPolicy({ ...end, policy_number: "A" });
    await addPolicy({ ...end, policy_number: "B", status: "inactive" });
    await addPolicy({ ...end, policy_number: "C", expires_on: "2027-03-01" });
    expect(await open()).toEqual(["A"]);
    expect(await open(asB)).toEqual([]);

    await change(id, "renewal_closed_for = expires_on");
    expect(await open()).toEqual([]);
    // Closed for that year only.
    await change(id, "expires_on = '2027-01-20'");
    expect(await open()).toEqual(["A"]);

    const next = await addPolicy({ ...end, policy_number: "A2", expires_on: "2028-01-10", renews_policy_id: id });
    expect(await open()).toEqual([]);
    await expect(addPolicy({ ...end, renews_policy_id: id })).rejects.toThrow("idx_policies_renews");
    await asA("delete from policies where id = $1", [next]);
    expect(await open()).toEqual(["A"]);
  });

  it("cannot renew another agent's policy or itself", async () => {
    const id = await addPolicy(end);
    const [client] = await asB("insert into clients (name, phone) values ('Bob', '1') returning id");
    const [kind] = await asB("insert into insurance_types (name) values ('Life') returning id");
    await expect(addPolicy({ ...end, client_id: client.id, insurance_type_id: kind.id, renews_policy_id: id }, asB)).rejects.toThrow("foreign key");
    await expect(change(id, "renews_policy_id = id")).rejects.toThrow("policies_renews_another");
  });
});
