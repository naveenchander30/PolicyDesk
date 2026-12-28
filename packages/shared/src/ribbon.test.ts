import { describe, expect, it } from "vitest";
import { olderThan, ribbon, ribbonDays, ribbonInWords, swelling, totalsByDay } from "./ribbon";
import { points } from "./test/path-points";

const TODAY = "2026-12-28";
const range = { from: -10, to: 30 };

const heights = (d: string) => points(d).map(([, y]) => y);
const spread = (d: string) => Math.max(...heights(d)) - Math.min(...heights(d));

describe("totalsByDay", () => {
  it("adds up each day, oldest first", () => {
    expect(
      totalsByDay([
        { due_date: "2027-01-02", amount: 100 },
        { due_date: "2026-12-20", amount: 50 },
        { due_date: "2027-01-02", amount: 25 }
      ])
    ).toEqual([{ day: "2026-12-20", amount: 50 }, { day: "2027-01-02", amount: 125 }]);
  });
});

describe("ribbonDays", () => {
  it("reaches back to the oldest late payment, within limits", () => {
    const from = (...days: string[]) => ribbonDays(days.map((day) => ({ day, amount: 1 })), TODAY).from;
    expect(from()).toBe(-9);
    expect(from("2027-01-05")).toBe(-9);
    expect(from("2026-12-08")).toBe(-23);
    expect(from("2024-01-01")).toBe(-30);
  });
});

describe("swelling", () => {
  it("grows with the amount", () => {
    const size = swelling([8000, 10000, 12000]);
    expect(size(12000) / size(8000)).toBeCloseTo(1.5);
  });

  it("keeps an outlier largest without flattening the rest", () => {
    const usual = [8000, 10000, 12000, 9000, 11000];
    const size = swelling([...usual, 2_500_000]);
    expect(size(2_500_000)).toBe(1);
    expect(size(10000)).toBeGreaterThan(0.3);
    expect(size(100_000)).toBeLessThan(size(150_000));
  });

  it("shows the smallest amount, and nothing where nothing is due", () => {
    const size = swelling([50, 90000, 100000]);
    expect(size(50)).toBeGreaterThan(0.05);
    expect(size(0)).toBe(0);
    expect(swelling([])(0)).toBe(0);
  });
});

describe("ribbon", () => {
  it("swells where money is due and is a thread elsewhere", () => {
    const { late, upcoming } = ribbon([{ day: "2027-01-05", amount: 10000 }], range, TODAY);
    expect(spread(late)).toBeLessThan(10);
    expect(spread(upcoming)).toBeGreaterThan(50);
  });

  it("does not show money due today as late", () => {
    const { late, upcoming, hasLate } = ribbon([{ day: TODAY, amount: 10000 }], range, TODAY);
    expect(hasLate).toBe(false);
    expect(spread(late)).toBeLessThan(10);
    expect(spread(upcoming)).toBeGreaterThan(50);
  });

  it("stays inside its box on busy days, however large they are", () => {
    const days = Array.from({ length: 28 }, (_, i) => ({ day: `2027-01-${String(i + 1).padStart(2, "0")}`, amount: 5_000_000 + i }));
    days.push({ day: "2027-01-29", amount: 99_999_999 });
    const all = heights(ribbon(days, { from: -10, to: 33 }, TODAY).upcoming);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...all)).toBeLessThanOrEqual(200);
  });

  it("adds up late money from before the days it shows", () => {
    const days = [{ day: "2025-01-01", amount: 700 }, { day: "2026-12-10", amount: 300 }, { day: "2026-12-20", amount: 5 }];
    expect(olderThan(days, range, TODAY)).toBe(1000);
    expect(ribbon(days, range, TODAY).hasLate).toBe(true);
  });

  it("names the largest days and keeps names apart", () => {
    const { labels } = ribbon(
      [
        { day: "2026-12-22", amount: 12400 },
        { day: "2026-12-26", amount: 18950 },
        { day: "2027-01-12", amount: 100 },
        { day: "2027-01-13", amount: 30000 }
      ],
      range,
      TODAY
    );
    expect(labels.map(({ text, isLate }) => [text, isLate])).toEqual([["22 Dec", true], ["13 Jan", false]]);
  });

  it("is light enough to send with a page", () => {
    const { late, upcoming } = ribbon([{ day: "2027-01-05", amount: 1 }], { from: -30, to: 30 }, TODAY);
    expect(late.length + upcoming.length).toBeLessThan(80_000);
  });
});

describe("ribbonInWords", () => {
  it("says how much is late and coming up, and when most of it is", () => {
    expect(
      ribbonInWords(
        [
          { day: "2026-12-22", amount: 12400 },
          { day: "2026-12-29", amount: 25000 },
          { day: "2027-01-13", amount: 30000 }
        ],
        TODAY
      )
    ).toBe(
      "Money due by day. ₹12,400 is late, due on 22 Dec. ₹55,000 is coming up, due on 2 days, most of it on 13 Jan (₹30,000)."
    );
  });

  it("says when nothing is late or nothing is due", () => {
    expect(ribbonInWords([{ day: TODAY, amount: 10 }], TODAY)).toContain("Nothing is late.");
    expect(ribbonInWords([], TODAY)).toBe("Money due by day. Nothing is due.");
  });
});
