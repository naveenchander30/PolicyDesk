import { describe, expect, it } from "vitest";
import { byNextDue, nextDue } from "./next-due";

const TODAY = "2026-12-28";
const open = (due_date: string | null, amount_due = 100, amount_paid = 0) => ({ status: "pending", due_date, amount_due, amount_paid });

describe("what somebody has to pay next", () => {
  it.each([
    ["nothing", [], { state: "none", owed: 0, day: null }],
    ["only what is paid", [{ ...open("2026-01-01"), status: "paid" }], { state: "none", owed: 0, day: null }],
    ["everything late together", [open("2026-12-27", 100, 40), open("2026-11-01"), open("2027-01-01")], { state: "late", owed: 160, day: "2026-11-01" }],
    ["today, which is not late", [open("2026-12-28"), open("2027-01-28")], { state: "coming", owed: 100, day: "2026-12-28" }],
    ["two on the same day", [open("2027-01-28"), open("2027-01-28")], { state: "coming", owed: 200, day: "2027-01-28" }],
    ["one without a day", [open(null)], { state: "coming", owed: 100, day: null }]
  ])("%s", (_name, payments, expected) => {
    expect(nextDue(payments, TODAY)).toEqual(expected);
  });

  it("puts the longest late first and nothing to pay last", () => {
    const list = [[], [open(null)], [open("2027-01-01")], [open("2026-12-01")], [open("2026-10-01")]].map((payments) => nextDue(payments, TODAY));
    expect([...list].sort(byNextDue)).toEqual([...list].reverse());
  });
});
