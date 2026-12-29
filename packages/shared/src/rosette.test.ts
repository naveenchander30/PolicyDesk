import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { points } from "./test/path-points";
import {
  currentPayment,
  dueInWords,
  policyFacts,
  rosette,
  rosetteInWords,
  yearsPaid,
  type PolicyFacts
} from "./rosette";

const TODAY = "2026-12-28";
const paid = (due_date: string | null, paid_on: string | null = due_date) => ({
  status: "paid", due_date, paid_on, amount_due: 12000, amount_paid: 12000
});
const open = (due_date: string | null) => ({
  status: "pending", due_date, paid_on: null, amount_due: 12000, amount_paid: 0
});
const every = (days: number, times: number) => Array.from({ length: times }, (_, i) => paid(addDays("2020-01-31", i * days)));

const facts = (changes: Partial<PolicyFacts> = {}): PolicyFacts => ({ years: 3, ring: "paid", daysLate: 0, ...changes });

describe("yearsPaid", () => {
  it("counts one year for each yearly payment", () => {
    expect(yearsPaid([paid("2024-12-24"), paid("2025-12-20"), open("2026-12-24")], "yearly")).toBe(2);
    expect(yearsPaid([], "yearly")).toBe(0);
  });

  it("counts only full years of monthly and quarterly payments", () => {
    expect(yearsPaid(every(30, 11), "monthly")).toBe(0);
    expect(yearsPaid(every(30, 12), "monthly")).toBe(1);
    expect(yearsPaid(every(30, 25), "monthly")).toBe(2);
    expect(yearsPaid(every(91, 7), "quarterly")).toBe(1);
    expect(yearsPaid(every(91, 8), "quarterly")).toBe(2);
  });

  it("counts a premium that was paid in two parts once", () => {
    expect(yearsPaid([paid("2025-12-01"), paid("2026-01-15")], "yearly")).toBe(1);
  });

  it("counts two half-yearly premiums as a year, and one paid in two parts only once", () => {
    const paid = (...days: string[]) => days.map((due_date) => ({ status: "paid", due_date }));
    expect(yearsPaid(paid("2025-01-05", "2025-07-05", "2026-01-05", "2026-07-05"), "half_yearly")).toBe(2);
    expect(yearsPaid(paid("2025-01-05", "2025-02-05", "2025-07-05"), "half_yearly")).toBe(1);
  });

  it("does not turn months into years when nobody noted the frequency", () => {
    expect(yearsPaid(every(30, 12), null)).toBe(1);
    expect(yearsPaid([paid("2024-01-01"), paid("2025-01-01"), paid("2026-01-01")], null)).toBe(3);
  });

  it("uses the day of payment when there is no due date, and does not guess without any date", () => {
    expect(yearsPaid([paid(null, "2024-05-01"), paid(null, "2025-05-01")], "yearly")).toBe(2);
    expect(yearsPaid([paid(null, null)], "yearly")).toBe(0);
  });
});

describe("policyFacts", () => {
  it("lets the ring stand for the oldest open payment", () => {
    const payments = [open("2027-01-10"), paid("2025-01-10"), open("2026-12-22"), open(null)];
    expect(currentPayment(payments)?.due_date).toBe("2026-12-22");
    expect(policyFacts(payments, "yearly", TODAY)).toEqual({ years: 1, ring: "late", daysLate: 6 });
  });

  it("closes the ring when everything is paid", () => {
    expect(policyFacts([paid("2024-12-01"), paid("2025-12-01")], "yearly", TODAY)).toEqual({
      years: 2, ring: "paid", daysLate: 0
    });
  });

  it("is not late on the due date itself or without one", () => {
    expect(policyFacts([open(TODAY)], "yearly", TODAY).ring).toBe("upcoming");
    expect(policyFacts([open(null)], "yearly", TODAY).ring).toBe("upcoming");
  });

  it("can speak about another payment of the same policy", () => {
    const later = open("2027-01-28");
    expect(policyFacts([open("2026-12-01"), later], "monthly", TODAY, later).ring).toBe("upcoming");
  });

  it("invents nothing for a policy without payments", () => {
    expect(policyFacts([], "yearly", TODAY)).toEqual({ years: 0, ring: "none", daysLate: 0 });
  });
});

describe("rosette", () => {
  const bands = (drawing: ReturnType<typeof rosette>) => drawing.strokes.filter(({ part }) => part === "band");
  const ring = (drawing: ReturnType<typeof rosette>) => drawing.strokes.find(({ part }) => part === "ring")!;

  it("draws one band per year, three lines each when large and at most five when small", () => {
    expect(bands(rosette(facts({ years: 7 }), "Health", 270))).toHaveLength(21);
    expect(bands(rosette(facts({ years: 7 }), "Health", 270)).at(-1)!.year).toBe(7);
    expect(bands(rosette(facts({ years: 7 }), "Health", 54))).toHaveLength(5);
    expect(bands(rosette(facts({ years: 0 }), "Health", 54)).filter(({ year }) => year)).toHaveLength(0);
  });

  it("closes the ring in the colour of the insurance once it is paid", () => {
    const drawing = rosette(facts(), "Motor", 54);
    expect(drawing.gap).toBe(0);
    expect(ring(drawing).color).toBe("motor");
    expect(ring(drawing).d).toMatch(/z$/);
  });

  it("leaves half of the ring open, in grey, while a payment is coming up", () => {
    const drawing = rosette(facts({ ring: "upcoming" }), "Motor", 54);
    expect(drawing.gap).toBe(0.5);
    expect(ring(drawing).color).toBe("dim");
    // The upper half is missing: only the ends of the ring, which lie on the waves, come near the middle.
    expect(points(ring(drawing).d).every(([, y]) => y > -5)).toBe(true);
  });

  it("widens the gap the later a payment gets, up to a limit", () => {
    const gap = (daysLate: number) => rosette(facts({ ring: "late", daysLate }), "Motor", 54).gap;
    expect(gap(1)).toBeLessThan(gap(6));
    expect(gap(6)).toBeLessThan(gap(12));
    expect(gap(400)).toBe(0.6);
    expect(ring(rosette(facts({ ring: "late", daysLate: 1 }), "Motor", 54)).color).toBe("late");
  });

  it("marks a policy without any payment with a dashed line", () => {
    const drawing = rosette(facts({ years: 0, ring: "none" }), "Motor", 54);
    expect(drawing.strokes.filter(({ part }) => part === "ring")).toEqual([expect.objectContaining({ isDashed: true, color: "dim" })]);
  });

  it("has a seed in the middle until a year is paid, which claims no year", () => {
    for (const size of [40, 270]) {
      for (const state of ["late", "upcoming", "paid", "none"] as const) {
        const { strokes } = rosette(facts({ years: 0, ring: state, daysLate: 6 }), "Health", size);
        const inside = strokes.filter(({ part }) => part === "band");
        expect(inside.every(({ detail, color, year }) => detail === "seed" && color === "health" && year === undefined)).toBe(true);
        // Solid: the middle, a square, reaches at least as far as the hole of the ring around it.
        const [middle, around] = inside;
        const distances = points(around.d).map(([x, y]) => Math.hypot(x, y));
        expect(points(middle.d)).toEqual([[-middle.width / 2, 0], [middle.width / 2, 0]]);
        expect(Math.max(...distances) - around.width / 2).toBeLessThan(middle.width / 2);
        // Far smaller than the innermost band of any drawing with years.
        expect(Math.max(...distances) + around.width / 2).toBeLessThan(20);
      }
      expect(rosette(facts({ years: 1, ring: "late" }), "Health", size).strokes.some(({ detail }) => detail)).toBe(false);
    }
  });

  it("shows the whole ring as a thin line behind an open one when there is no band around it", () => {
    for (const state of ["late", "upcoming"] as const) {
      const { strokes } = rosette(facts({ years: 0, ring: state, daysLate: 25 }), "Life", 40);
      const [rest, open] = strokes.slice(-2);
      expect(rest).toMatchObject({ part: "ring", detail: "rest", color: "dim" });
      expect(rest.d.endsWith("z")).toBe(true);
      expect(rest.width).toBeLessThan(open.width / 2);
      expect(open.detail).toBeUndefined();
      // The open part lies exactly on it.
      const whole = points(rest.d).map(([x, y]) => Math.hypot(x, y));
      for (const [x, y] of points(open.d)) {
        expect(Math.hypot(x, y)).toBeLessThanOrEqual(Math.max(...whole) + 0.1);
        expect(Math.hypot(x, y)).toBeGreaterThanOrEqual(Math.min(...whole) - 0.1);
      }
    }
    expect(rosette(facts({ years: 0, ring: "paid" }), "Life", 40).strokes.some(({ detail }) => detail === "rest")).toBe(false);
  });

  it("has as many waves as the insurance says, and stays inside the drawing", () => {
    for (const [type, waves] of [["Motor", 8], ["Health", 5], ["Life", 10]] as const) {
      const distances = points(ring(rosette(facts(), type, 270)).d).slice(1).map(([x, y]) => Math.hypot(x, y));
      const peaks = distances.filter((r, i) => r > distances.at(i - 1)! && r >= distances[(i + 1) % distances.length]);
      expect(peaks, type).toHaveLength(waves);
      expect(Math.max(...distances)).toBeLessThan(100);
    }
  });

  it("stays small enough for long lists, even after forty years", () => {
    const length = (years: number, size: number) =>
      rosette(facts({ years }), "Life", size).strokes.reduce((sum, { d }) => sum + d.length, 0);
    expect(length(40, 54)).toBeLessThan(6_000);
    const { strokes } = rosette(facts({ years: 40 }), "Life", 270);
    // Lines may never be wider than the space between them.
    expect(strokes[0].width).toBeLessThan(62 / 120);
  });
});

describe("in words", () => {
  it("does not speak of years when there is only one premium", () => {
    const paid = { status: "paid", due_date: "2020-01-05", amount_due: 500000 };
    expect(rosetteInWords(policyFacts([paid], "single"), paid).years).toBe("One premium, paid for the whole policy.");
    expect(rosetteInWords(policyFacts([], "single"), null).years).toBe("One premium for the whole policy.");
  });

  it("says when a payment is due", () => {
    expect(dueInWords("2026-12-22", TODAY)).toBe("6 days late");
    expect(dueInWords("2026-12-27", TODAY)).toBe("1 day late");
    expect(dueInWords(TODAY, TODAY)).toBe("Due today");
    expect(dueInWords("2027-01-04", TODAY)).toBe("Due 4 Jan 2027");
    expect(dueInWords(null, TODAY)).toBe("No due date");
  });

  it("says the same as the drawing", () => {
    const words = (payments: ReturnType<typeof open>[]) =>
      Object.values(rosetteInWords(policyFacts(payments, "yearly", TODAY), currentPayment(payments), TODAY)).join(" ");
    expect(words([paid("2025-12-22") as never, open("2026-12-22")])).toBe(
      "1 year paid, one band each. The open ring is ₹12,000, 6 days late."
    );
    expect(words([paid("2024-12-22") as never, paid("2025-12-22") as never])).toBe(
      "2 years paid, one band each. The outer ring is closed: ₹12,000 is paid."
    );
    expect(words([])).toBe("No full year recorded yet, only a dot in the middle. No payments recorded.");
  });

  it("names what is still owed when a part was paid", () => {
    const partly = { ...open("2027-01-04"), amount_paid: 2000 };
    expect(rosetteInWords(policyFacts([partly], "yearly", TODAY), partly, TODAY).ring).toBe(
      "The open ring is ₹10,000, due 4 Jan 2027."
    );
  });
});
