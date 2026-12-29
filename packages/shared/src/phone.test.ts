import { describe, expect, it } from "vitest";
import { numberToCall, whatsAppNumber } from "./phone";

describe("whatsAppNumber", () => {
  it.each([
    ["98765 43210", "+919876543210"],
    ["098765-43210", "+919876543210"],
    ["+91 (98765) 43210", "+919876543210"],
    ["0091 98765 43210", "+919876543210"],
    ["+44 20 7946 0018", "+442079460018"]
  ])("reads %s as %s", (typed, number) => {
    expect(whatsAppNumber(typed)).toBe(number);
  });

  it.each(["", "98765", "98765 43210 / 98111 22334", "+91 98765 432", "ask her son"])(
    "does not guess what %j could be",
    (typed) => {
      expect(whatsAppNumber(typed)).toBeNull();
    }
  );
});

describe("numberToCall", () => {
  it.each([
    ["98765 43210", "+919876543210"],
    // A hyphen that does not break, and a longer dash, as other programs write them.
    ["98765\u201143210 (son)", "9876543210"],
    ["022\u20132345\u20136789", "02223456789"],
    ["98765 43210 / 98111 22334", "9876543210"],
    ["98765 43210 - 98111 22334", "9876543210"],
    ["98765 43210 98111 22334", "9876543210"],
    ["98765 43210 (2)", "9876543210"],
    ["Office 2: 98765 43210", "9876543210"],
    ["Flat 12, +91 98765 43210", "+919876543210"],
    ["080 2345 6789 / 98765 43210", "08023456789"],
    ["+1 987 654 3210 (work)", "+19876543210"],
    ["+44 20 7946 0958, 98765 43210", "+442079460958"],
    ["ext 12", null],
    ["", null]
  ])("finds the number in %j", (typed, number) => {
    expect(numberToCall(typed)).toBe(number);
  });
});
