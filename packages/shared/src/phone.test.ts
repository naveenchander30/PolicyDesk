import { describe, expect, it } from "vitest";
import { whatsAppNumber } from "./phone";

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
