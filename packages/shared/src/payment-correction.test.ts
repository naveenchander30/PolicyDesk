import { describe, expect, it } from "vitest";
import { isDay } from "./dates";
import { checkPayment, type PaymentFacts } from "./payment-correction";
import { fill, TEXTS } from "./texts";

const paid: PaymentFacts = { amount_due: 12000, due_date: "2026-12-01", status: "paid", amount_paid: 11500, paid_on: "2026-12-05" };
const check = (change: Partial<PaymentFacts>, wasPaid = true) => checkPayment({ ...paid, ...change }, { wasPaid, today: "2026-12-28" });

describe("checkPayment", () => {
  it("accepts a paid payment, also when another amount was received", () => {
    expect(check({})).toEqual({ payment: paid });
  });

  it("takes back what was received when the payment is unpaid after all", () => {
    expect(check({ status: "pending" })).toEqual({ payment: { ...paid, status: "pending", amount_paid: 0, paid_on: null } });
  });

  it("keeps the part that was received for a payment that was not paid before", () => {
    const partly = { status: "pending", amount_paid: 5000, paid_on: null } as const;
    expect(check({ ...partly, amount_due: 9000 }, false)).toEqual({ payment: { ...paid, ...partly, amount_due: 9000 } });
    expect(check({ ...partly, amount_due: 5000 }, false)).toEqual({ problems: { amount_due: fill(TEXTS.payment.coveredAlready, { amount: "₹5,000" }) } });
  });

  it.each([
    [{ amount_due: null }, { amount_due: TEXTS.payment.amountMissing }],
    [{ amount_due: 0 }, { amount_due: TEXTS.payment.amountMissing }],
    [{ amount_due: NaN }, { amount_due: TEXTS.payment.amountMissing }],
    [{ due_date: "" }, { due_date: TEXTS.payment.dueDateMissing }],
    [{ due_date: "2026-02-30" }, { due_date: TEXTS.payment.dateWrong }],
    [{ amount_paid: 0 }, { amount_paid: TEXTS.payment.receivedMissing }],
    [{ paid_on: null }, { paid_on: TEXTS.payment.paidOnMissing }],
    [{ paid_on: "2026-12-29" }, { paid_on: TEXTS.payment.paidOnLater }]
  ])("refuses %j", (change, problems) => {
    expect(check(change)).toEqual({ problems });
  });
});

describe("isDay", () => {
  it("knows the calendar", () => {
    expect(["2028-02-29", "2026-12-31"].every(isDay)).toBe(true);
    expect(["2026-02-29", "2026-13-01", "1/2/2026", "infinity", "", null].some(isDay)).toBe(false);
  });
});

describe("fill", () => {
  it("fills every gap and never leaves one open", () => {
    expect(fill("{a} and {b}", { a: 1, b: "two" })).toBe("1 and two");
    expect(() => fill("{a}", {})).toThrow('"a"');
  });
});
