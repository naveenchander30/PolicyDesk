// @vitest-environment node

// The routes and queries for correcting records, with the real database and its access rules.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { factsOf } from "@policydesk/shared/payment-changes";
import { checkPayment, PAYMENT_RULES, type PaymentFacts } from "@policydesk/shared/payment-correction";
import { POLICY_RULES, RecordSaver, type SavedPolicy } from "@policydesk/shared/safe-save";
import type { Payment } from "@/features/payments/payment.types";
import { recordStore } from "@/lib/record-store";
import { deletePayment, fetchPaymentHistory, restorePayment, undoCorrection } from "@/features/payments/payment-corrections";
import { ask, startChatApp } from "@/test/chat-app";
import { DELETE as remove, GET as look } from "./[id]/route";

vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => app.session }));
const app = await startChatApp();
afterAll(() => app.db.close());

const of = (id: string) => ({ params: Promise.resolve({ id }) });
let asha: string;
let policy: string;

const payments = async () => (await app.session.from("payments").select("*").order("due_date")).data as Payment[];

beforeEach(async () => {
  asha = await app.reset();
  const [type] = await app.asA("insert into insurance_types (name) values ('Motor') returning id");
  [{ id: policy }] = (await app.asA("insert into policies (client_id, insurance_type_id) values ($1, $2) returning id", [asha, type.id])) as { id: string }[];
  await app.asA("insert into payments (policy_id, amount_due, due_date) values ($1, 1200, '2026-12-01')", [policy]);
});

describe("correcting a payment", () => {
  const corrected = (change: Partial<PaymentFacts>) => {
    const checked = checkPayment(
      { amount_due: 1300, due_date: "2026-12-02", status: "paid", amount_paid: 1250, paid_on: "2026-12-03", ...change },
      { today: "2026-12-28" }
    );
    if ("problems" in checked) throw new Error("Not a valid example.");
    return checked.payment;
  };

  const correct = (seen: Payment, input: PaymentFacts) =>
    new RecordSaver<PaymentFacts>(factsOf(seen), PAYMENT_RULES).save(recordStore("payments", { id: seen.id }, app.session), input);

  it("saves, writes down and undoes a correction", async () => {
    const [seen] = await payments();
    const input = corrected({});
    await correct(seen, input);
    expect((await payments())[0]).toMatchObject(input);
    expect(await undoCorrection(app.session, { ...seen, ...input, amount_paid: 1 }, seen)).toMatchObject({ state: "changed" });
    expect(await undoCorrection(app.session, { ...seen, ...input }, seen)).toEqual({ state: "saved" });
    expect(await undoCorrection(app.session, { ...seen, ...input }, seen)).toEqual({ state: "already" });
    expect((await payments())[0]).toEqual(seen);
    expect((await fetchPaymentHistory(app.session, policy)).map(({ action, is_automatic }) => [action, is_automatic])).toEqual([["changed", false], ["changed", false]]);
  });

  it("does not overwrite or delete what somebody changed in the meantime", async () => {
    const [seen] = await payments();
    await app.asA("update payments set status = 'paid', amount_paid = 1200, paid_on = '2026-12-04'");
    const before = await payments();
    await expect(correct(seen, corrected({}))).rejects.toThrow("It says now: Amount received: ₹1,200, Paid on: 4 Dec 2026.");
    expect(await deletePayment(app.session, seen)).toMatchObject({ state: "changed" });
    expect(await payments()).toEqual(before);
  });

  it("deletes and brings back", async () => {
    const [seen] = await payments();
    expect(await deletePayment(app.session, seen)).toEqual({ state: "saved" });
    expect(await payments()).toEqual([]);
    expect(await deletePayment(app.session, seen)).toEqual({ state: "gone" });
    expect(await restorePayment(app.session, seen.id)).toBe(true);
    expect(await payments()).toEqual([seen]);
  });

  it("reports a failure instead of a result", async () => {
    const [seen] = await payments();
    app.database = () => Response.json({ message: "down" }, { status: 400 });
    await expect(deletePayment(app.session, seen)).rejects.toMatchObject({ message: "down" });
    await expect(undoCorrection(app.session, seen, seen)).rejects.toMatchObject({ message: "down" });
    await expect(restorePayment(app.session, seen.id)).rejects.toMatchObject({ message: "down" });
  });
});

describe("saving a policy", () => {
  const read = async () => (await app.session.from("policies").select("*").eq("id", policy).single()).data as SavedPolicy;
  const automatic = { premium_amount: 1000, frequency: "monthly", due_date: "2027-01-05", auto_instalments: true };

  it("does not move the first day back when a change of frequency is repeated after a lost answer", async () => {
    await app.session.from("policies").update(automatic).eq("id", policy);
    const seen = await read();
    const saver = new RecordSaver<SavedPolicy>(seen, POLICY_RULES);
    const store = recordStore<SavedPolicy>("policies", { id: policy }, app.session);
    const wanted = { ...seen, frequency: "quarterly" };
    const lost = { ...store, write: async (...change: Parameters<typeof store.write>) => { await store.write(...change); throw new TypeError("Failed to fetch"); } };
    await expect(saver.save(lost, wanted)).rejects.toThrow("Failed to fetch");
    const after = [await read(), await payments()];

    await saver.save(store, wanted);
    expect([await read(), await payments()]).toEqual(after);
  });

  it("keeps a premium from another device, and lets other fields stand side by side", async () => {
    const seen = await read();
    const store = recordStore<SavedPolicy>("policies", { id: policy }, app.session);
    await app.asA("update policies set policy_number = 'P-2' where id = $1", [policy]);
    await new RecordSaver<SavedPolicy>(seen, POLICY_RULES).save(store, { ...seen, vehicle_number: "KA 01" });
    expect(await read()).toMatchObject({ policy_number: "P-2", vehicle_number: "KA 01" });

    await app.asA("update policies set premium_amount = 1500 where id = $1", [policy]);
    await expect(new RecordSaver<SavedPolicy>(seen, POLICY_RULES).save(store, { ...seen, grace_days: 9 })).rejects.toThrow("Premium: ₹1,500");
    expect(await read()).toMatchObject({ premium_amount: 1500, grace_days: null });
  });
});

describe("deleting a client", () => {
  it("shows first, then deletes what was shown", async () => {
    const seen = await (await look(new Request("http://app.test"), of(asha))).json();
    expect(seen).toMatchObject({ policies: 1, payments: 1, unpaid: 1, owed: 1200 });
    expect((await remove(ask("DELETE", { seen }), of(asha))).status).toBe(204);
    expect(await payments()).toEqual([]);
    expect((await remove(ask("DELETE", { seen }), of(asha))).status).toBe(404);
  });

  it("deletes nothing when something changed, and shows it", async () => {
    const seen = await (await look(new Request("http://app.test"), of(asha))).json();
    await app.asA("insert into payments (policy_id, amount_due) values ($1, 10)", [policy]);
    const answer = await remove(ask("DELETE", { seen }), of(asha));
    expect(answer.status).toBe(409);
    expect((await answer.json()).contents).toMatchObject({ payments: 2, owed: 1210 });
    expect(await payments()).toHaveLength(2);
  });

  it("is refused for another agent, for nobody, from another site and without a list", async () => {
    const seen = await (await look(new Request("http://app.test"), of(asha))).json();
    expect((await remove(ask("DELETE", {}), of(asha))).status).toBe(400);
    const foreign = new Request("http://app.test", { method: "DELETE", headers: { Origin: "http://evil.test" }, body: JSON.stringify({ seen }) });
    expect((await remove(foreign, of(asha))).status).toBe(403);
    app.signIn("b");
    expect((await look(new Request("http://app.test"), of(asha))).status).toBe(404);
    expect((await remove(ask("DELETE", { seen }), of(asha))).status).toBe(404);
    app.signIn(null);
    expect((await remove(ask("DELETE", { seen }), of(asha))).status).toBe(401);
    app.signIn("a");
    expect(await payments()).toHaveLength(1);
  });
});
