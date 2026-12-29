import { fireEvent, screen } from "@testing-library/react-native";
import {
  breakDown, functions, loseAnswers, openApp, openTab, pickDay, press, repair, sentWith, tables, type, useTestApp,
} from "../test-app";

type Row = Record<string, unknown>;

let payment: Row;
/** What the payment said before it was corrected. */
let before: Row;

/** The payments are in the list of all payments and in their policy, as the database would answer. */
function book(...payments: Row[]) {
  tables.payments = payments;
  tables.policies = [
    {
      id: "p1", client_id: "c1", insurance_type_id: "t1", policy_number: "POL-1", premium_amount: 12000, status: "active",
      insurance_types: { name: "Motor" }, clients: { name: "Asha" },
      get payments() {
        return tables.payments;
      },
    },
  ];
}

async function openPolicy() {
  await openApp();
  await openTab("Policies");
  await press(/^Asha/);
}

const fireSwitch = (value: boolean) => fireEvent(screen.getByLabelText("Paid"), "valueChange", value);

const editPayment = () => press(/^(Due|Paid) \d/);

describe("correcting payments", () => {
  useTestApp();

  beforeEach(() => {
    // Like the database: only while the payment is still as it was seen after the correction.
    functions.undo_payment_change = ({ p_payment_id, p_seen }) => {
      const now = tables.payments.find(({ id }) => id === p_payment_id);
      if (!now || Object.entries(p_seen as Row).some(([fact, value]) => now[fact] !== value)) return false;
      Object.assign(now, before);
      return true;
    };
    payment = {
      id: "a", policy_id: "p1", amount_due: 12000, due_date: "2026-12-15", status: "pending", amount_paid: 0, paid_on: null,
    };
    before = { ...payment };
    book(payment);
  });

  it("corrects a payment only as it was seen, and puts everything back with Undo", async () => {
    await openPolicy();
    await editPayment();
    type("Amount due (₹)", "12,500");
    await press("Save changes");

    expect(sentWith("PATCH")[0]).toMatchObject({
      params: { id: "eq.a", amount_due: "eq.12000", due_date: "eq.2026-12-15", status: "eq.pending", paid_on: "is.null" },
      body: { amount_due: 12500 },
    });
    expect(screen.queryByText("Edit payment")).toBeNull();
    expect(screen.getByText("Payment corrected.")).toBeTruthy();
    expect(screen.getByText("₹12,500")).toBeTruthy();

    await press("Undo");
    expect(screen.getByText("Undone. The payment is as before.")).toBeTruthy();
    expect(payment).toMatchObject({ amount_due: 12000 });
  });

  it("does not guess the day of an older payment without one, and leaves its undo to the database", async () => {
    Object.assign(payment, { status: "paid", amount_paid: 12000, paid_on: null });
    before = { ...payment };
    await openPolicy();
    expect(screen.getByText("Paid, date not recorded")).toBeTruthy();
    await press("Paid, date not recorded");
    await press("Save changes");
    expect(screen.getByText("Enter the day it was paid.")).toBeTruthy();
    await pickDay("Paid on", "2026-12-05");
    await press("Save changes");
    expect(payment.paid_on).toBe("2026-12-05");

    await press("Undo");
    expect(sentWith("RPC").at(-1)).toMatchObject({
      table: "undo_payment_change",
      body: { p_payment_id: "a", p_seen: { status: "paid", amount_due: 12000, amount_paid: 12000, paid_on: "2026-12-05" } },
    });
    expect(payment.paid_on).toBeNull();
    expect(screen.getByText("Undone. The payment is as before.")).toBeTruthy();
  });

  it("does not undo over a later change, and counts as undone when only the answer was lost", async () => {
    await openPolicy();
    await editPayment();
    type("Amount due (₹)", "12,500");
    await press("Save changes");
    loseAnswers("RPC undo_payment_change");
    await press("Undo");
    expect(screen.getByText("Not sure whether it was undone. Could not reach the server. Check your connection and try again.")).toBeTruthy();
    repair();
    await press("Try again");
    expect(screen.getByText("Undone. The payment is as before.")).toBeTruthy();

    await editPayment();
    type("Amount due (₹)", "12,500");
    await press("Save changes");
    payment.amount_due = 9000;
    await press("Undo");
    expect(screen.getByText("Not undone, because this payment was changed in the meantime.")).toBeTruthy();
    expect(payment.amount_due).toBe(9000);
  });

  it("says first that a received amount goes when a payment is set to unpaid", async () => {
    Object.assign(payment, { status: "paid", amount_paid: 11000, paid_on: "2026-12-05" });
    await openPolicy();
    await editPayment();
    expect(screen.getByLabelText("Amount received (₹)")).toHaveProp("value", "11000");
    fireSwitch(false);
    expect(screen.getByText(/₹11,000 received on 5 Dec 2026 will be\s+removed\./)).toBeTruthy();
    await press("Save changes");
    expect(payment).toMatchObject({ status: "pending", amount_paid: 0, paid_on: null });
  });

  it("refuses a day of payment after today, in the words of the shared rules", async () => {
    Object.assign(payment, { status: "paid", amount_paid: 12000, paid_on: "2026-12-24" });
    await openPolicy();
    await editPayment();
    await press("Save changes");
    expect(screen.getByText("The day it was paid cannot be after today.")).toBeTruthy();
    expect(sentWith("PATCH")).toEqual([]);
  });

  it("keeps what somebody else has changed in the meantime", async () => {
    await openPolicy();
    await editPayment();
    Object.assign(payment, { amount_due: 9000 });
    type("Amount due (₹)", "12,500");
    await press("Save changes");
    expect(screen.getByText(/Nothing was saved, and what you typed is still here\. It says now: Amount due: ₹9,000\./)).toBeTruthy();
    expect(payment.amount_due).toBe(9000);
    expect(screen.queryByText("Undo")).toBeNull();
    expect(screen.getByLabelText("Amount due (₹)")).toHaveProp("value", "12,500");
    await press("Load the changes");
    expect(screen.getByLabelText("Amount due (₹)")).toHaveProp("value", "9000");
    await press("Save changes");
    expect(screen.queryByText("Edit payment")).toBeNull();
    // Nothing was corrected, so there is nothing to take back either.
    expect(screen.queryByText("Payment corrected.")).toBeNull();
  });

  it("keeps the part that was received when only the due date is corrected", async () => {
    payment.amount_paid = 4000;
    await openPolicy();
    await editPayment();
    await pickDay("Due date", "2026-12-28");
    await press("Save changes");
    expect(payment).toMatchObject({ due_date: "2026-12-28", amount_paid: 4000, status: "pending" });
  });

  it("counts as saved when only the answer was lost", async () => {
    await openPolicy();
    await editPayment();
    type("Amount due (₹)", "12,500");
    loseAnswers("PATCH payments");
    await press("Save changes");
    expect(screen.getByText("Could not reach the server. Check your connection and try again.")).toBeTruthy();
    repair();
    await press("Save changes");
    expect(screen.getByText("Payment corrected.")).toBeTruthy();
    expect(payment.amount_due).toBe(12500);
  });

  it("deletes a payment at once and brings it back with Undo", async () => {
    await openPolicy();
    await editPayment();
    await press("Delete payment");
    expect(screen.getByText("Deleted ₹12,000 due 15 Dec 2026.")).toBeTruthy();
    expect(screen.getByText("No payments yet")).toBeTruthy();

    functions.restore_payment = ({ p_payment_id }) => {
      expect(p_payment_id).toBe("a");
      tables.payments.push(payment);
      return true;
    };
    await press("Undo");
    expect(screen.getByText("₹12,000 due 15 Dec 2026 is back.")).toBeTruthy();
    expect(screen.queryByText("No payments yet")).toBeNull();
  });

  it("does not delete a payment that was paid in the meantime", async () => {
    await openPolicy();
    await editPayment();
    Object.assign(payment, { status: "paid", amount_paid: 12000, paid_on: "2026-12-20" });
    await press("Delete payment");
    expect(screen.getByText(/^This payment was changed in the meantime\. Nothing was saved\. It says now: Payment status: Paid/)).toBeTruthy();
    expect(tables.payments).toHaveLength(1);
  });

  it("offers another try when deleting fails", async () => {
    await openPolicy();
    await editPayment();
    breakDown("DELETE payments");
    await press("Delete payment");
    expect(screen.getByText("₹12,000 due 15 Dec 2026 was not deleted. The database is being repaired.")).toBeTruthy();
    repair();
    await press("Try again");
    expect(tables.payments).toEqual([]);
  });

  it("shows what was changed and deleted, and brings back only what is gone", async () => {
    const event = (id: string, payment_id: string, action: string, before: Row | null, after: Row | null) =>
      ({ id, policy_id: "p1", payment_id, action, before, after, happened_at: "2026-12-22T19:00:00Z" });
    const gone = { ...payment, id: "b", amount_due: 500 };
    tables.payment_history = [
      event("1", "b", "deleted", gone, null),
      event("2", "a", "changed", { ...payment, amount_due: 11000 }, payment),
      event("3", "a", "deleted", payment, null),
      { ...event("4", "a", "changed", { ...payment, amount_due: 10000 }, { ...payment, amount_due: 11000 }), is_automatic: true },
    ];
    await openPolicy();
    expect(screen.queryByText(/^Deleted/)).toBeNull();
    await press("Changes to payments");
    expect(screen.getByText("Deleted: ₹500 due 15 Dec 2026")).toBeTruthy();
    expect(screen.getByText("Due 15 Dec 2026: amount due ₹11,000 → ₹12,000")).toBeTruthy();
    expect(screen.getByText("Due 15 Dec 2026: amount due ₹10,000 → ₹11,000, by PolicyDesk")).toBeTruthy();
    expect(screen.getAllByText("23 Dec 2026")).toHaveLength(4);
    expect(screen.getAllByText("Bring back")).toHaveLength(1);

    functions.restore_payment = () => Boolean(tables.payments.push(gone));
    await press(/^Bring back/);
    expect(screen.queryByText("Bring back")).toBeNull();
  });

  it("does not pretend that nothing was changed when the history cannot be loaded", async () => {
    await openPolicy();
    breakDown("GET payment_history");
    await press("Changes to payments");
    expect(screen.queryByText("No payment was changed or deleted.")).toBeNull();
    repair();
    await press("Try again");
    expect(screen.getByText("No payment was changed or deleted.")).toBeTruthy();
  });
});
