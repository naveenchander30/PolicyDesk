import { describe, expect, it } from "vitest";
import {
  type Cell, isMonthFirstOnly, readAmount, readDate, readFrequency, readNumber, readPaymentStatus, readPolicyStatus, readText, textOf
} from "./import-values";

const rules = { monthFirst: false, thisYear: 2026 };
const date = (cell: Cell, more = {}) => readDate(cell, { ...rules, ...more });

describe("readDate", () => {
  it.each([
    ["15/12/2026", "2026-12-15"], ["5/6/2026", "2026-06-05"], ["05-06-26", "2026-06-05"], ["1.2.1998", "1998-02-01"],
    ["01/04/98", "1998-04-01"], ["31/3/56", "2056-03-31"], ["15 Dec 2026", "2026-12-15"], ["15-DEC-26", "2026-12-15"],
    ["1st April, 2026", "2026-04-01"], ["December 15, 2026", "2026-12-15"], ["2026-12-15", "2026-12-15"],
    ["2026-12-15T00:00:00Z", "2026-12-15"], ["15/12/2026 00:00", "2026-12-15"], [{ day: "2028-02-29" }, "2028-02-29"],
    [46371, "2026-12-15"]
  ])("reads %j", (cell, day) => expect(date(cell)).toMatchObject({ value: day }));

  it.each(["", "  ", "-", "NA", "n/a", null])("takes %j as empty", (cell) => expect(date(cell)).toEqual({ value: null }));

  it.each([
    ["31/02/2026", /not a day/], ["12/25/2026", /month first/], ["soon", /not a date/], ["2026", /not a date/], [15.5, /not a date/],
    ["1/1/0001", /too far/], ["15/13/26", /not a day/], ["32 Dec 2026", /not a day/]
  ])("does not guess about %j", (cell, reason) => {
    const { value, problem } = date(cell);
    expect(value).toBeNull();
    expect(problem).toMatch(reason);
  });

  it("does not trust 05/06 when other dates of the column have the month first", () => {
    expect(isMonthFirstOnly("12/25/2026")).toBe(true);
    expect(isMonthFirstOnly("25/12/2026")).toBe(false);
    expect(date("05/06/2026", { isMixed: true }).problem).toMatch(/two different days/);
    expect(date("05/05/2026", { isMixed: true })).toEqual({ value: "2026-05-05" });
    expect(date("25/12/2026", { isMixed: true })).toEqual({ value: "2026-12-25" });
    expect(date("05/06/2026", { monthFirst: true })).toEqual({ value: "2026-05-06" });
    expect(date("25/12/2026", { monthFirst: true }).problem).toMatch(/not a day/);
  });
});

describe("readAmount", () => {
  it.each([["1,50,000", 150000], ["Rs. 12,500/-", 12500], ["₹ 1,200.50", 1200.5], [1200.5, 1200.5], [1249.9999999999998, 1250]])(
    "reads %j", (cell, amount) => expect(readAmount(cell)).toEqual({ value: amount })
  );
  it.each(["12.345", "-500", -500, "1.5 lakh", "0", "12000 + GST", 12.3456, "1e5"])("refuses %j", (cell) => {
    expect(readAmount(cell)).toMatchObject({ value: null, problem: expect.stringContaining("not an amount") });
  });
  it("accepts zero only where nothing may have been received", () => {
    expect(readAmount("0", { allowZero: true })).toEqual({ value: 0 });
    expect(readAmount(0, { allowZero: true })).toEqual({ value: 0 });
    expect(readAmount("₹0.00", { allowZero: true })).toEqual({ value: 0 });
  });
});

describe("text and numbers", () => {
  it("cleans what comes along when copying, and keeps other scripts", () => {
    expect(textOf(" Asha\u00a0 \n Rao\u200e ")).toBe("Asha Rao");
    expect(textOf("आशा राव")).toBe("आशा राव");
    expect(textOf("a\u0000b\ud83d")).toBe("ab");
    expect(textOf(919876543210)).toBe("919876543210");
  });
  it("takes off the apostrophe that an export adds, and only that", () => {
    expect(textOf("'+919876543210")).toBe("+919876543210");
    expect(textOf("''=x")).toBe("'=x");
    expect(textOf("'98 model")).toBe("'98 model");
  });
  it("notices numbers that a spreadsheet has shortened", () => {
    expect(readNumber("9.87654E+09", "Phone").problem).toMatch(/shortened/);
    expect(readNumber(1234567890123456, "Policy number").problem).toMatch(/shortened/);
    expect(readNumber(987654321012, "Phone")).toEqual({ value: "987654321012" });
    expect(readNumber("5E12345", "Policy number")).toEqual({ value: "5E12345" });
  });
  it("refuses overlong texts", () => expect(readText("x".repeat(11), "Name", 10).problem).toBe("Name is longer than 10 characters."));
});

describe("choices", () => {
  it("knows how agents write them", () => {
    expect(["YLY", "Hly", "QLY", "Mly", "Half-Yearly", "SSS", "Single Premium", "छमाही", "Annual"].map((cell) => readFrequency(cell).value)).toEqual(
      ["yearly", "half_yearly", "quarterly", "monthly", "half_yearly", "monthly", "single", "half_yearly", "yearly"]
    );
    expect(["In force", "Lapsed", "ACTIVE", ""].map((cell) => readPolicyStatus(cell).value)).toEqual(["active", "inactive", "active", null]);
    expect(["Paid", "due", "Not paid", "Received"].map((cell) => readPaymentStatus(cell).value)).toEqual(["paid", "pending", "pending", "paid"]);
  });
  it("does not guess", () => {
    expect(readFrequency(12).problem).toContain('"12"');
    expect(readPolicyStatus("paid-up").problem).toContain('"paid-up"');
  });
});
