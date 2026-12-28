import { describe, expect, it } from "vitest";
import { formatRupees, parseRupees } from "./money";

describe("formatRupees", () => {
  it.each([
    [0, "₹0"],
    [5, "₹5"],
    [500, "₹500"],
    [1000, "₹1,000"],
    [15000, "₹15,000"],
    [150000, "₹1,50,000"],
    [12345678, "₹1,23,45,678"],
    [99999999.99, "₹9,99,99,999.99"],
    [1500.5, "₹1,500.50"],
    [0.05, "₹0.05"],
    [0.1 + 0.2, "₹0.30"],
    [-2500, "-₹2,500"]
  ])("shows %d as %s", (amount, expected) => {
    expect(formatRupees(amount)).toBe(expected);
  });

  it("shows a dash when there is no amount", () => {
    expect(formatRupees(null)).toBe("—");
    expect(formatRupees(undefined)).toBe("—");
  });
});

describe("parseRupees", () => {
  it.each([
    ["15000", 15000],
    ["15,000", 15000],
    ["1,50,000", 150000],
    ["150,000", 150000],
    ["1,23,45,678", 12345678],
    ["1,500.50", 1500.5],
    [" 12000 ", 12000],
    ["₹15,000", 15000],
    ["₹ 1,50,000", 150000],
    ["Rs. 15,000/-", 15000],
    ["rs 500", 500],
    ["INR 500", 500],
    ["0.50", 0.5],
    ["99999999.99", 99999999.99]
  ])("reads %j as %d", (text, expected) => {
    expect(parseRupees(text)).toBe(expected);
  });

  it.each([
    "", "   ", "abc", "15000abc", "-75", "0", "0.00", "15,00", "1,5000", "15,000,", ",15,000",
    "1.234", "15.000,50", "1e5", "15 000", "100000000", "12.5.6", "NaN", "Infinity"
  ])("refuses %j", (text) => {
    expect(parseRupees(text)).toBeNull();
  });
});
