import { describe, expect, it } from "vitest";
import type { Cell } from "./import-values";
import { findHeadings, understandSheet } from "./understand-sheet";

// An invented sheet with headings that no list has: short forms, typing mistakes and other words.
const HEADINGS = ["Sl", "Custmer Name", "Moblie Nmbr", "Kind of Policy", "Polcy Numbr", "Sum Assured", "Premum Amt", "Policy Exp Dt", "D.O.B"];
const ROWS: Cell[][] = [
  [1, "Meena Iyer", "98450 12345", "Motor", "OG/2231/004512", 500000, 12500, "31/03/2027", "12/05/1980"],
  [2, "Imran Khan", "91234 56780", "Health", "OG/2231/004977", 1000000, 18200, "15/06/2027", "03/11/1975"],
  [3, "Kavya Nair", "90080 11223", "Life", "LX/8841/120034", 2500000, 24000, "09/01/2040", "27/08/1991"]
];
const understand = (headings: Cell[] = HEADINGS, rows = ROWS) => understandSheet("Sheet1", headings, rows);

describe("understandSheet", () => {
  it("finds columns by what their headings mean and what is in them, and says that it did", () => {
    const { kind, columns, unsure, guessed } = understand();
    expect(kind).toBe("policies");
    expect(columns).toEqual({ clientName: 1, phone: 2, insuranceType: 3, policyNumber: 4, premium: 6, expiresOn: 7 });
    expect(unsure).toEqual([]);
    expect(guessed.sort()).toEqual(["clientName", "expiresOn", "insuranceType", "phone", "policyNumber", "premium"]);
  });
  it("never takes a sum assured for the premium, or a birthday for a date of the policy", () => {
    const { columns } = understand(["Client Name", "Type", "Sum Assured", "D.O.B"], ROWS.map((row) => [row[1], row[3], row[5], row[8]]));
    expect(columns).toEqual({ clientName: 0, insuranceType: 1 });
  });
  it("keeps to the known headings, and does not call those worked out", () => {
    const { columns, guessed } = understand(["Name", "Mobile", "Type", "Premum Amt"], ROWS.map((row) => [row[1], row[2], row[3], row[6]]));
    expect(columns).toEqual({ clientName: 0, phone: 1, insuranceType: 2, premium: 3 });
    expect(guessed).toEqual(["premium"]);
  });
  it("leaves two columns that are equally good to the agent", () => {
    const { columns, unsure } = understand(["Name", "Type", "Premum Amt", "Premum Amt"], ROWS.map((row) => [row[1], row[3], row[6], row[6]]));
    expect(columns.premium).toBeUndefined();
    expect(unsure).toContain("premium");
  });
  it("knows a list of policies that lacks a column, so that only that one is asked for", () => {
    const { kind, columns } = understand(["Client Name", "Policy No", "Premium"], ROWS.map((row) => [row[1], row[4], row[6]]));
    expect({ kind, columns }).toEqual({ kind: "policies", columns: { clientName: 0, policyNumber: 1, premium: 2 } });
  });
  it("says nothing about a sheet of something else, or an empty one", () => {
    expect(understand(["Colour", "Size"], [["Red", "L"], ["Blue", "M"]])).toEqual({ kind: null, columns: {}, unsure: [], guessed: [] });
    expect(understand([null, null], []).kind).toBeNull();
  });
  it("finds the row with headings that are not on the list", () => {
    const rows: Cell[][] = [["Policy register 2026"], [], HEADINGS, ...ROWS];
    expect(findHeadings(rows.map((cells) => ({ cells })))).toBe(2);
    expect(findHeadings([])).toBe(0);
  });
  it("is not kept busy by a wide sheet with long cells", () => {
    const long = "x(1/2".repeat(6_000);
    const start = performance.now();
    understand(Array(100).fill(long), Array.from({ length: 200 }, () => Array(100).fill(long)));
    expect(performance.now() - start).toBeLessThan(3_000);
  });
});
