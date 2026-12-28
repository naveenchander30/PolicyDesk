// @vitest-environment node

// The routes and queries for correcting records, with the real database and its access rules.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkPayment, type PaymentFacts } from "@policydesk/shared/payment-correction";
import type { Payment } from "@/features/payments/payment.types";
import { correctPayment, deletePayment, fetchPaymentHistory, restorePayment, undoCorrection } from "@/features/payments/payment-corrections";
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
      "2026-12-28"
    );
    if ("problems" in checked) throw new Error("Not a valid example.");
    return checked.payment;
  };

  it("saves, writes down and undoes a correction", async () => {
    const [seen] = await payments();
    const input = corrected({});
    expect(await correctPayment(app.session, seen, input)).toBe("saved");
    expect((await payments())[0]).toMatchObject(input);
    expect(await undoCorrection(app.session, { ...seen, ...input, amount_paid: 1 })).toBe("changed-meanwhile");
    expect(await undoCorrection(app.session, { ...seen, ...input })).toBe("saved");
    expect((await payments())[0]).toEqual(seen);
    expect((await fetchPaymentHistory(app.session, policy)).map(({ action, is_automatic }) => [action, is_automatic])).toEqual([["changed", false], ["changed", false]]);
  });

  it("does not overwrite or delete what somebody changed in the meantime", async () => {
    const [seen] = await payments();
    await app.asA("update payments set status = 'paid', amount_paid = 1200, paid_on = '2026-12-04'");
    const before = await payments();
    expect(await correctPayment(app.session, seen, corrected({}))).toBe("changed-meanwhile");
    expect(await deletePayment(app.session, seen)).toBe("changed-meanwhile");
    expect(await payments()).toEqual(before);
  });

  it("deletes and brings back", async () => {
    const [seen] = await payments();
    expect(await deletePayment(app.session, seen)).toBe("saved");
    expect(await payments()).toEqual([]);
    expect(await deletePayment(app.session, seen)).toBe("changed-meanwhile");
    expect(await restorePayment(app.session, seen.id)).toBe(true);
    expect(await payments()).toEqual([seen]);
  });

  it("reports a failure instead of a result", async () => {
    const [seen] = await payments();
    app.database = () => Response.json({ message: "down" }, { status: 400 });
    await expect(deletePayment(app.session, seen)).rejects.toMatchObject({ message: "down" });
    await expect(undoCorrection(app.session, seen)).rejects.toMatchObject({ message: "down" });
    await expect(restorePayment(app.session, seen.id)).rejects.toMatchObject({ message: "down" });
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
