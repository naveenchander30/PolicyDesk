// @vitest-environment node

// The real migration files in a real Postgres: commission.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startMessages } from "./message-project";
import type { Row, Run } from "./project";

const { db, publicKey, asA, asB, startOver } = await startMessages({ open: true });
afterAll(() => db.close());

let asha: string;
let motor: string;
let health: string;
let acme: string;

const one = async (run: Run, sql: string, params?: unknown[]) => (await run(sql, params))[0];
const add = async (table: string, row: Row, run: Run = asA) => {
  const columns = Object.keys(row);
  return (await one(run, `insert into ${table} (${columns}) values (${columns.map((_, i) => `$${i + 1}`)}) returning *`, Object.values(row))) as Row & { id: string };
};
const policy = async (facts: Row = {}) =>
  (await add("policies", { client_id: asha, insurance_type_id: motor, insurer_id: acme, starts_on: "2026-01-01", ...facts })).id;
const paid = async (policy_id: string, facts: Row = {}) =>
  (await add("payments", { policy_id, amount_due: 1000, amount_paid: 1000, due_date: "2026-12-01", paid_on: "2026-12-05", status: "paid", ...facts })).id;
const expected = () => asA("select amount::float, rate::float, is_first_year as first, earned_on::text as day from commission_expected order by earned_on, amount");
const gaps = async () => (await asA("select missing from commission_gaps('2020-01-01', '2030-01-01')")).map(({ missing }) => missing);
const apply = async (replace = false, since = "2020-01-01") => (await one(asA, "select apply_commission_rates($1, $2) as n", [since, replace])).n;

beforeEach(async () => {
  asha = await startOver();
  motor = (await add("insurance_types", { name: "Motor" })).id;
  health = (await add("insurance_types", { name: "Health" })).id;
  acme = (await add("insurers", { name: "Acme" })).id;
});

describe("the commission to expect", () => {
  beforeEach(async () => { await add("commission_rates", { insurer_id: acme, first_year_rate: 15, renewal_rate: 7.5 }); });

  it("is noted when a premium is paid, and goes when that is taken back", async () => {
    const id = await paid(await policy(), { status: "pending", amount_paid: 0, paid_on: null });
    expect(await expected()).toEqual([]);
    await asA("update payments set status = 'paid', amount_paid = 1000, paid_on = '2026-12-05' where id = $1", [id]);
    expect(await expected()).toEqual([{ amount: 150, rate: 15, first: true, day: "2026-12-05" }]);
    await asA("update payments set status = 'pending', amount_paid = 0, paid_on = null where id = $1", [id]);
    expect(await expected()).toEqual([]);
  });

  it("uses the renewal rate after a year, and for a policy that follows another", async () => {
    const old = await policy({ starts_on: "2025-12-02" });
    await paid(old, { due_date: "2026-11-24", paid_on: "2026-12-01" });
    // A renewal premium can be due up to a week before the year is over.
    await paid(old, { due_date: "2026-11-25", paid_on: "2026-12-02" });
    await paid(await policy({ starts_on: "2026-12-01", renews_policy_id: old }), { paid_on: "2026-12-03" });
    expect((await expected()).map(({ rate }) => rate)).toEqual([15, 7.5, 7.5]);
  });

  it("takes the most specific rate, and the tax out of the premium", async () => {
    await add("commission_rates", { insurer_id: acme, insurance_type_id: health, first_year_rate: 20, renewal_rate: 10, gst_percent: 18 });
    const single = await policy();
    await add("commission_rates", { policy_id: single, first_year_rate: 1, renewal_rate: 1 });
    await paid(await policy(), { paid_on: "2026-12-01" });
    await paid(await policy({ insurance_type_id: health }), { paid_on: "2026-12-02" });
    await paid(single, { paid_on: "2026-12-03" });
    // 1000 with 18% tax inside is 847.46 without.
    expect((await expected()).map(({ amount }) => amount)).toEqual([150, 169.49, 10]);
  });

  it("keeps the rate of the day when the rate or the payment changes later", async () => {
    const id = await paid(await policy());
    await asA("update commission_rates set first_year_rate = 30");
    await asA("update payments set amount_paid = 800, paid_on = '2026-12-06' where id = $1", [id]);
    expect(await expected()).toEqual([{ amount: 120, rate: 15, first: true, day: "2026-12-06" }]);
    // Only when the agent asks for it.
    expect(await apply(true, "2026-12-07")).toBe(0);
    expect(await apply(true)).toBe(1);
    expect(await expected()).toMatchObject([{ amount: 240, rate: 30 }]);
    // Without a rate, what was noted stays.
    await asA("delete from commission_rates");
    expect(await apply(true)).toBe(0);
    expect(await expected()).toMatchObject([{ amount: 240 }]);
  });

  it("is worked out again when the insurer was wrong", async () => {
    const other = (await add("insurers", { name: "Bharat" })).id;
    await add("commission_rates", { insurer_id: other, first_year_rate: 5, renewal_rate: 5 });
    const id = await policy();
    await paid(id);
    await asA("update policies set insurer_id = $2 where id = $1", [id, other]);
    expect(await expected()).toMatchObject([{ amount: 50 }]);
    await asA("update policies set insurer_id = null where id = $1", [id]);
    expect(await expected()).toEqual([]);
    expect(await gaps()).toEqual(["insurer"]);
  });

  it.each([
    // Eleven more after the first, which was due on the first day.
    ["2025-12-05", "2025-12-05", "2026-11-05", true],
    // Paid from three days before the start. The twelfth is a month before the thirteenth.
    ["2025-12-05", "2025-12-02", "2026-11-02", true],
    ["2025-12-05", "2025-12-02", "2026-12-02", false],
    // The first one came three weeks later, so the twelfth is due just before the year is over.
    ["2025-12-05", "2025-12-30", "2026-11-30", true],
    ["2025-12-05", "2025-12-30", "2026-12-30", false]
  ])("knows the last monthly premium of a year: started %s, first due %s, due %s", async (starts_on, first, due_date, isFirst) => {
    const id = await policy({ starts_on, frequency: "monthly", premium_amount: 1000 });
    await add("payments", { policy_id: id, amount_due: 1000, due_date: first });
    await paid(id, { due_date });
    expect(await expected()).toMatchObject([{ first: isFirst }]);
  });

  it("keeps the rate of that day when a payment comes back or is marked as paid again", async () => {
    const id = await paid(await policy());
    const noted = await expected();
    await asA("update commission_rates set first_year_rate = 30, renewal_rate = 30, gst_percent = 18");
    await asA("update payments set status = 'pending', amount_paid = 0, paid_on = null");
    expect(await expected()).toEqual([]);
    await asA("update payments set status = 'paid', amount_paid = 1000, paid_on = '2026-12-05'");
    expect(await expected()).toEqual(noted);
    await asA("delete from payments");
    await asA("delete from commission_rates");
    await asA("select restore_payment($1)", [id]);
    expect(await expected()).toEqual(noted);
    expect((await asA("select (commission->>'rate')::float as rate from payment_history where action = 'deleted'"))[0].rate).toBe(15);
  });

  it("does not take the rates of another insurer for a payment that comes back", async () => {
    const other = (await add("insurers", { name: "Bharat" })).id;
    await add("commission_rates", { insurer_id: other, first_year_rate: 5, renewal_rate: 5 });
    const id = await paid(await policy());
    await asA("delete from payments");
    await asA("update policies set insurer_id = $1", [other]);
    await asA("select restore_payment($1)", [id]);
    expect(await expected()).toMatchObject([{ amount: 50 }]);
  });

  it("follows a corrected start date and an earlier policy, with the rates of that day", async () => {
    const before = await policy({ starts_on: "2024-01-01" });
    const id = await policy();
    const payment = await paid(id);
    await asA("update commission_rates set first_year_rate = 30, renewal_rate = 20");
    const preview = async (change: Row, run = asA) => (await one(run, "select preview_commission($1) as p", [{ id, ...change }])).p;
    const first = { rate: 15, is_first_year: true, amount: 150 };
    const renewal = { rate: 7.5, is_first_year: false, amount: 75 };
    const changed = [{ payment_id: payment, due_date: "2026-12-01", paid_on: "2026-12-05", amount_paid: 1000, before: first, after: renewal }];

    expect(await preview({ starts_on: "2025-01-01" })).toEqual(changed);
    expect(await preview({ renews_policy_id: before })).toEqual(changed);
    expect(await preview({ starts_on: "2026-02-01" })).toEqual([]);
    expect(await preview({ starts_on: "2025-01-01" }, asB)).toEqual([]);
    await expect(publicKey("select preview_commission('{}')")).rejects.toThrow("permission denied");
    expect(await expected()).toMatchObject([{ rate: 15 }]);

    await asA("update policies set starts_on = '2025-01-01' where id = $1", [id]);
    expect(await expected()).toMatchObject([{ rate: 7.5, amount: 75, first: false }]);
    await asA("update policies set starts_on = '2026-01-01' where id = $1", [id]);
    expect(await expected()).toMatchObject([{ rate: 15, amount: 150, first: true }]);
    await asA("update policies set renews_policy_id = $2 where id = $1", [id, before]);
    expect(await expected()).toMatchObject([{ rate: 7.5 }]);
    await asA("update policies set renews_policy_id = null where id = $1", [id]);
    expect(await expected()).toMatchObject([{ rate: 15 }]);

    // A renewal stays one when the earlier policy is deleted.
    await asA("update policies set renews_policy_id = $2 where id = $1", [id, before]);
    await asA("delete from policies where id = $1", [before]);
    expect(await expected()).toMatchObject([{ rate: 7.5 }]);
  });

  it("goes with the payment, and comes back with it", async () => {
    const id = await paid(await policy());
    await asA("delete from payments");
    expect(await expected()).toEqual([]);
    await asA("select restore_payment($1)", [id]);
    expect(await expected()).toMatchObject([{ amount: 150 }]);
    await asA("delete from clients");
    expect(await expected()).toEqual([]);
  });
});

describe("what is missing", () => {
  it("is named, and nothing is made up", async () => {
    const none = await policy({ insurer_id: null });
    const noStart = await policy({ starts_on: null });
    await paid(none);
    await paid(noStart);
    expect((await gaps()).sort()).toEqual(["insurer", "rate"]);
    await add("commission_rates", { insurer_id: acme, first_year_rate: 15, renewal_rate: 5 });
    expect((await gaps()).sort()).toEqual(["insurer", "start"]);
    expect(await apply()).toBe(0);
    expect(await expected()).toEqual([]);
    // The date of signing is good enough, and completes it at once.
    await asA("update policies set signed_on = '2026-06-01' where id = $1", [noStart]);
    expect(await expected()).toMatchObject([{ amount: 150 }]);
    expect(await gaps()).toEqual(["insurer"]);
  });

  it("does not ask for a start when both rates are the same", async () => {
    await paid(await policy({ starts_on: null }));
    await add("commission_rates", { insurer_id: acme, first_year_rate: 5, renewal_rate: 5 });
    expect(await gaps()).toEqual(["outdated"]);
    expect(await apply()).toBe(1);
    expect(await apply()).toBe(0);
    expect(await gaps()).toEqual([]);
  });
});

describe("comparing with what came in", () => {
  it("shows expected, received, tax and difference per insurer and month", async () => {
    await add("commission_rates", { insurer_id: acme, first_year_rate: 10, renewal_rate: 10 });
    const id = await policy();
    await paid(id);
    await paid(id, { paid_on: "2026-12-31", amount_paid: 500, due_date: "2026-12-20" });
    await paid(id, { paid_on: "2026-11-30", due_date: "2026-11-20" });
    await add("commission_received", { insurer_id: acme, for_month: "2026-12-01", received_on: "2027-01-10", amount: 140, tds: 2.8 });
    await add("commission_received", { insurer_id: acme, for_month: "2026-12-01", received_on: "2027-02-10", amount: -20, notes: "Cancelled policy" });
    const summary = "select insurer_name as name, month::text, premiums::int, expected::float, received::float, tds::float, difference::float from commission_summary('2026-11-01', '2026-12-31')";
    expect(await asA(summary)).toEqual([
      { name: "Acme", month: "2026-12-01", premiums: 2, expected: 150, received: 120, tds: 2.8, difference: -30 },
      { name: "Acme", month: "2026-11-01", premiums: 1, expected: 100, received: 0, tds: 0, difference: -100 }
    ]);
    expect(await asB(summary)).toEqual([]);
  });

  it("refuses entries that cannot be right", async () => {
    const entry = { insurer_id: acme, for_month: "2026-12-01", received_on: "2027-01-10", amount: 100, tds: 5 };
    for (const wrong of [{ for_month: "2026-12-02" }, { amount: 0 }, { amount: "NaN" }, { tds: 101 }, { tds: -1 }, { amount: -5 }]) {
      await expect(add("commission_received", { ...entry, ...wrong }), JSON.stringify(wrong)).rejects.toThrow("check");
    }
    for (const wrong of [{ first_year_rate: 101 }, { renewal_rate: -1 }, { insurance_type_id: motor, insurer_id: null }, { insurer_id: null }]) {
      await expect(add("commission_rates", { insurer_id: acme, first_year_rate: 1, renewal_rate: 1, ...wrong })).rejects.toThrow("check");
    }
  });
});

describe("access", () => {
  it("allows one rate per thing and one insurer per name", async () => {
    await expect(add("insurers", { name: " ACME " })).rejects.toThrow("idx_insurers_name");
    await add("insurers", { name: "Acme" }, asB);
    for (const what of [{ insurer_id: acme }, { insurer_id: acme, insurance_type_id: motor }, { policy_id: await policy() }]) {
      await add("commission_rates", { ...what, first_year_rate: 1, renewal_rate: 1 });
      await expect(add("commission_rates", { ...what, first_year_rate: 1, renewal_rate: 1 })).rejects.toThrow("duplicate key");
    }
  });

  it("keeps each agent's records apart", async () => {
    await add("commission_rates", { insurer_id: acme, first_year_rate: 10, renewal_rate: 10 });
    await paid(await policy());
    await add("commission_received", { insurer_id: acme, for_month: "2026-12-01", received_on: "2027-01-10", amount: 1 });
    for (const table of ["insurers", "commission_rates", "commission_expected", "commission_received"]) {
      expect(await asA(`select 1 from ${table}`), table).toHaveLength(1);
      expect(await asB(`select 1 from ${table}`), table).toEqual([]);
      expect(await asB(`delete from ${table} returning 1`), table).toEqual([]);
      await expect(publicKey(`select 1 from ${table}`), table).rejects.toThrow("permission denied");
    }
    await expect(add("commission_rates", { insurer_id: acme, first_year_rate: 1, renewal_rate: 1 }, asB)).rejects.toThrow("foreign key");
    await expect(add("commission_received", { insurer_id: acme, for_month: "2026-12-01", received_on: "2027-01-10", amount: 1 }, asB)).rejects.toThrow("foreign key");
    expect((await one(asB, "select apply_commission_rates('2020-01-01', true) as n")).n).toBe(0);
    expect(await asB("select * from commission_gaps('2020-01-01', '2030-01-01')")).toEqual([]);
    await expect(asA("delete from insurers")).rejects.toThrow("foreign key");
  });
});
