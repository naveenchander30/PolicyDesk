import { dayInIndia, daysBetween, formatDay } from "./dates";
import { formatRupees } from "./money";

// The ribbon is a band of fine lines that runs through the days. Where money falls due it swells, and its width is the
// amount. Late money lies to the left of today. As with the rosette, this returns path data and words only.

/** What is due on one day, added up. */
export type DayTotal = { day: string; amount: number };

export type RibbonLabel = {
  day: string;
  text: string;
  /** Where it belongs, from 0 (left edge) to 1 (right edge). */
  at: number;
  isLate: boolean;
  /** There is only room for it on a wide screen. */
  needsRoom: boolean;
};

export type Ribbon = {
  width: number;
  height: number;
  /** One path for all lines before today, and one for today and later. */
  late: string;
  upcoming: string;
  /** Where today begins, from 0 to 1. */
  today: number;
  hasLate: boolean;
  labels: RibbonLabel[];
  /** Late money from before the first day that is drawn. */
  older: number;
};

export type RibbonDays = { from: number; to: number };

const LINES = 20;
const UNITS_PER_DAY = 40;
const HEIGHT = 200;
// The thin band that is left where nothing is due, and the largest swelling, both from the middle outwards.
const THREAD = 3;
const LARGEST = 86;
const STEP = 0.25;

/**
 * The days a ribbon shows, counted from today. It reaches back to the oldest late payment, but not further than
 * `mostBack`, so that recent days keep their room when something has been late for a year.
 */
export function ribbonDays(days: DayTotal[], today: string, mostBack = 30, ahead = 30): RibbonDays {
  const oldest = Math.max(0, ...days.map(({ day }) => daysBetween(day, today)));
  return { from: -Math.min(mostBack, Math.max(9, oldest + 3)), to: ahead };
}

/**
 * How much the ribbon swells for each amount, from 0 to 1. Up to twice the usual day (the median) the width grows with
 * the amount. Above that it only grows with every doubling, so that one very large premium stays the largest without
 * flattening all the others. Twenty times the usual day fills the ribbon.
 */
export function swelling(amounts: number[]): (amount: number) => number {
  const sorted = amounts.filter((amount) => amount > 0).sort((a, b) => a - b);
  const usual = sorted[Math.floor((sorted.length - 1) / 2)] ?? 1;
  const bend = 2 * usual;

  return (amount) => {
    if (amount <= 0) return 0;
    if (amount <= bend) return Math.max(0.08, (amount / bend) * 0.65);
    return Math.min(1, 0.65 + (0.35 * Math.log(amount / bend)) / Math.log(10));
  };
}

export function ribbon(days: DayTotal[], range: RibbonDays, today: string = dayInIndia()): Ribbon {
  const size = swelling(days.map(({ amount }) => amount));
  const placed = days
    .filter(({ amount }) => amount > 0)
    .map(({ day, amount }) => ({ day, amount, offset: daysBetween(today, day), size: size(amount) }));
  const visible = placed.filter(({ offset }) => offset >= range.from && offset < range.to);
  const late = visible.filter(({ offset }) => offset < 0);
  const upcoming = visible.filter(({ offset }) => offset >= 0);

  const length = range.to - range.from;
  const share = (offset: number) => (offset - range.from) / length;

  return {
    width: length * UNITS_PER_DAY,
    height: HEIGHT,
    // The two sides are worked out apart, so that money due today never looks late.
    late: band(late, range.from, 0, range.from),
    upcoming: band(upcoming, 0, range.to, range.from),
    today: share(0),
    hasLate: placed.some(({ offset }) => offset < 0),
    labels: labels(visible, range).map((label) => ({ ...label, at: share(label.offset + 0.5) })),
    older: placed.filter(({ offset }) => offset < range.from).reduce((sum, { amount }) => sum + amount, 0)
  };
}

type Swell = { offset: number; size: number };

function band(swells: Swell[], from: number, to: number, origin: number): string {
  // The middle of a day is where its money is. Neighbouring days are joined without adding up, because two equal
  // days next to each other are not one larger day.
  function halfWidth(at: number) {
    const total = swells.reduce((sum, { offset, size }) => {
      const distance = at - offset - 0.5;
      return Math.abs(distance) > 4 ? sum : sum + (size * Math.exp(-(distance ** 2) / 0.9)) ** 4;
    }, 0);
    return THREAD + LARGEST * total ** 0.25;
  }

  const steps = Math.round((to - from) / STEP);
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const at = from + i * STEP;
    return { x: (at - origin) * UNITS_PER_DAY, at, half: halfWidth(at) };
  });

  let d = "";
  for (let line = 0; line < LINES; line++) {
    const phase = (Math.PI * line) / (LINES - 1);
    const y = points.map(({ at, half }) => HEIGHT / 2 + half * Math.cos(phase + at * 0.42));
    const slope = (i: number) => (y[Math.min(i + 1, steps)] - y[Math.max(i - 1, 0)]) / (i === 0 || i === steps ? 1 : 2);
    const third = (STEP * UNITS_PER_DAY) / 3;

    d += `M${round(points[0].x)} ${round(y[0])}`;
    for (let i = 1; i <= steps; i++) {
      const [x0, x1] = [points[i - 1].x, points[i].x];
      const start = i === 1 ? `C${round(x0 + third)} ${round(y[0] + slope(0) / 3)} ` : "S";
      d += `${start}${round(x1 - third)} ${round(y[i] - slope(i) / 3)} ${round(x1)} ${round(y[i])}`;
    }
  }
  return d;
}

const round = (number: number) => String(Math.round(number * 10) / 10);

/** Names the days with the most money, as many as fit without running into each other or into "today". */
function labels(visible: { day: string; amount: number; offset: number }[], { from, to }: RibbonDays) {
  const chosen: { day: string; text: string; offset: number; isLate: boolean; needsRoom: boolean }[] = [];
  const byAmount = [...visible].sort((a, b) => b.amount - a.amount || a.offset - b.offset);

  for (const [daysApart, needsRoom] of [[6, false], [3, true]] as const) {
    for (const { day, offset } of byAmount) {
      const isFree = [...chosen.map((label) => label.offset), -0.5].every((other) => Math.abs(other - offset) >= daysApart);
      const isAtEdge = offset < from + 2 || offset > to - 3;
      if (isFree && !isAtEdge) chosen.push({ day, text: formatDay(day), offset, isLate: offset < 0, needsRoom });
    }
  }
  return chosen.sort((a, b) => a.offset - b.offset);
}

/** The ribbon in words. `days` are the same days that it is drawn from. */
export function ribbonInWords(days: DayTotal[], today: string = dayInIndia()): string {
  const withMoney = days.filter(({ amount }) => amount > 0);
  if (withMoney.length === 0) return "Money due by day. Nothing is due.";

  const describe = (part: DayTotal[], name: string) => {
    if (part.length === 0) return `Nothing is ${name}.`;
    const sum = part.reduce((total, { amount }) => total + amount, 0);
    const largest = part.reduce((most, day) => (day.amount > most.amount ? day : most));
    const on = part.length === 1 ? `on ${formatDay(largest.day)}` : `on ${part.length} days, most of it on ${formatDay(largest.day)} (${formatRupees(largest.amount)})`;
    return `${formatRupees(sum)} is ${name}, due ${on}.`;
  };

  return [
    "Money due by day.",
    describe(withMoney.filter(({ day }) => day < today), "late"),
    describe(withMoney.filter(({ day }) => day >= today), "coming up")
  ].join(" ");
}

/** Adds up what is owed on each day, oldest first. */
export function totalsByDay(owed: { due_date: string; amount: number }[]): DayTotal[] {
  const totals = new Map<string, number>();
  for (const { due_date, amount } of owed) totals.set(due_date, (totals.get(due_date) ?? 0) + amount);
  return [...totals].map(([day, amount]) => ({ day, amount })).sort((a, b) => a.day.localeCompare(b.day));
}
