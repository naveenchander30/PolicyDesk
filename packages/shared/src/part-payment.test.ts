import { expect, it } from "vitest";
import { amountOwed } from "./payment-status";
import { paidFacts, partPayment } from "./payment-changes";

it("adds each receipt in paise and takes only the remainder on full payment", () => {
  const start = { status: "pending", amount_due: 100, amount_paid: 0 };
  const after = partPayment(partPayment(start, "99.97"), "0.01");
  expect(after).toMatchObject({ status: "pending", amount_paid: 99.98, paid_on: null });
  expect(amountOwed(after)).toBe(0.02);
  for (const value of ["0", "-1", "0.02", "1"]) expect(() => partPayment(after, value)).toThrow();
  const paid = paidFacts(after, "2027-01-01");
  expect(paid).toMatchObject({ status: "paid", amount_paid: 100, paid_on: "2027-01-01" });
  expect(amountOwed(paid)).toBe(0);
  expect(() => partPayment(paid, "0.01")).toThrow();
});
