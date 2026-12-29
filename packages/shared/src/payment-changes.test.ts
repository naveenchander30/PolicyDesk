import { describe, expect, it } from "vitest";
import { changePayment, factsOf, paidFacts, whyNotChanged, whyNotMarked, whyNotUndone } from "./payment-changes";
import type { PaymentFacts } from "./payment-correction";

const open = { id: "a", amount_due: 12000, due_date: "2026-12-10", status: "pending", amount_paid: 500, paid_on: null };
const wanted = paidFacts(open, "2026-12-28");
const refused = (row: object | null) => changePayment(wanted, { write: async () => false, read: async () => row });

describe("changing a payment with one press", () => {
  it("marks everything together, and compares nothing else", () => {
    expect(wanted).toEqual({ amount_due: 12000, due_date: "2026-12-10", status: "paid", amount_paid: 12000, paid_on: "2026-12-28" });
    expect(factsOf({})).toEqual({ amount_due: null, due_date: null, status: null, amount_paid: null, paid_on: null });
  });

  it("does not read again what was saved", async () => {
    expect(await changePayment(wanted, { write: async () => true, read: () => Promise.reject(new Error()) })).toEqual({ state: "saved" });
  });

  it.each([
    ["is paid somewhere else", { ...open, status: "paid", amount_paid: 9, paid_on: "2026-12-01" }, "This payment was already marked as paid."],
    ["is paid by a try whose answer was lost", { ...open, ...wanted }, "This payment was already marked as paid."],
    ["has another amount", { ...open, amount_due: 15000 }, "This payment was changed in the meantime. Nothing was saved. It says now: Amount due: ₹15,000."],
    ["has no day any more", { ...open, due_date: null }, "This payment was changed in the meantime. Nothing was saved. It says now: Due date: empty."],
    ["is gone", null, "This payment was deleted in the meantime. Nothing was saved."]
  ])("says what is true when the payment %s", async (_name, row, text) => {
    const outcome = await refused(row);
    if (outcome.state === "saved") throw new Error("It was not saved.");
    expect(whyNotMarked(outcome, open)).toBe(text);
  });

  it("does not say about a correction that the payment was marked", async () => {
    const now: PaymentFacts = { ...wanted, amount_paid: 7 };
    expect(whyNotChanged({ state: "changed", now }, open)).toContain("Payment status: Paid, Amount received: ₹7, Paid on: 28 Dec 2026.");
    expect(whyNotUndone({ state: "changed", now })).toBe("Not undone, because this payment was changed in the meantime.");
    expect(whyNotUndone({ state: "gone" })).toBe("Not undone, because this payment was deleted in the meantime.");
  });
});
