import { describe, expect, it } from "vitest";
import { amountOwed, paymentState } from "./payment-status";

const today = "2026-12-22";

describe("paymentState", () => {
  it("is overdue from the day after the due date", () => {
    expect(paymentState({ status: "pending", due_date: "2026-12-21" }, today)).toBe("overdue");
    expect(paymentState({ status: "pending", due_date: "2026-12-22" }, today)).toBe("pending");
    expect(paymentState({ status: "pending", due_date: "2026-12-23" }, today)).toBe("pending");
  });

  it("is paid once paid, however late", () => {
    expect(paymentState({ status: "paid", due_date: "2026-01-01" }, today)).toBe("paid");
  });

  it("goes by the date, not by a stored overdue status", () => {
    expect(paymentState({ status: "overdue", due_date: "2027-01-10" }, today)).toBe("pending");
    expect(paymentState({ status: "overdue", due_date: "2026-12-01" }, today)).toBe("overdue");
  });

  it("cannot be overdue without a due date", () => {
    expect(paymentState({ status: "pending", due_date: null }, today)).toBe("pending");
  });
});

describe("amountOwed", () => {
  it("is the amount due less what was paid", () => {
    expect(amountOwed({ status: "pending", amount_due: 15000, amount_paid: 5000 })).toBe(10000);
    expect(amountOwed({ status: "pending", amount_due: 15000, amount_paid: null })).toBe(15000);
  });

  it("is nothing once the payment is marked paid", () => {
    expect(amountOwed({ status: "paid", amount_due: 15000, amount_paid: 0 })).toBe(0);
  });

  it("never goes below zero", () => {
    expect(amountOwed({ status: "pending", amount_due: 100, amount_paid: 150 })).toBe(0);
    expect(amountOwed({ status: "pending", amount_due: null })).toBe(0);
  });
});
