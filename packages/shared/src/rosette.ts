import { dayInIndia, daysBetween, formatDate } from "./dates";
import { insuranceLook, type LineColor } from "./insurance-look";
import { formatRupees } from "./money";
import { PathWriter } from "./path-writer";
import { amountOwed, paymentState } from "./payment-status";
import { fill, TEXTS } from "./texts";

// A rosette is the drawing of one policy, like the engraved pattern on a bond. It has one band for every year that is
// paid, and an outer ring for the current premium. Before the first full year it has a seed in the middle. Everything here returns numbers, path data and words, so that the
// web app can put them in an <svg> and the phone app can hand them to its own drawing library.

type RecordedPayment = {
  id?: string;
  status: string;
  due_date?: string | null;
  paid_on?: string | null;
  amount_due?: number | null;
  amount_paid?: number | null;
};

/** What the drawing of a policy says. */
export type PolicyFacts = {
  /** Years that are paid in full, as far as payments were recorded. */
  years: number;
  /** The current premium. "none" means that no payment was ever recorded. */
  ring: "paid" | "late" | "upcoming" | "none";
  /** Only above zero when the ring is late. */
  daysLate: number;
  /** Paid once for the whole policy, so its one band does not stand for a year. */
  isSingle?: boolean;
};

export type Stroke = {
  d: string;
  /** The inside, with a band for every paid year, or the outer ring. */
  part: "band" | "ring";
  /**
   * Only in a drawing without a paid year. "seed" is the dot in the middle, in the place of the bands. "rest" is the
   * whole ring as a thin line behind the open one, which without any band would look like a loose stroke.
   */
  detail?: "seed" | "rest";
  color: LineColor | "late" | "dim";
  /** In units of the drawing, which is always 200 wide. */
  width: number;
  /** The year this line belongs to, counted from 1. The ring and the seed have none. */
  year?: number;
  isDashed?: boolean;
};

export type Rosette = {
  viewBox: string;
  strokes: Stroke[];
  /** The part of the outer ring that is missing, from 0 (closed) to 1. */
  gap: number;
};

const INSTALMENTS: Record<string, number> = { single: 1, yearly: 1, half_yearly: 2, quarterly: 4, monthly: 12 };

// Two paid payments closer together than this belong to the same instalment, for example when one was paid in two
// parts. Due dates move a little from year to year, so it is less than the full interval. Without a known frequency only
// payments a whole year apart count, because anything shorter could turn months into years.
const DAYS_APART: Record<string, number> = { yearly: 270, half_yearly: 135, quarterly: 68, monthly: 22 };
const DAYS_APART_UNKNOWN = 360;

/** The number of full years that recorded payments cover. It never guesses: a payment without any date does not count. */
export function yearsPaid(payments: RecordedPayment[], frequency?: string | null): number {
  const days = payments
    .filter((payment) => payment.status === "paid")
    .map((payment) => payment.due_date ?? payment.paid_on)
    .filter((day): day is string => Boolean(day))
    .sort();

  const apart = DAYS_APART[frequency ?? ""] ?? DAYS_APART_UNKNOWN;
  let instalments = 0;
  let last: string | null = null;
  for (const day of days) {
    if (last && daysBetween(last, day) < apart) continue;
    instalments += 1;
    last = day;
  }
  return Math.floor(instalments / (INSTALMENTS[frequency ?? ""] ?? 1));
}

/** The oldest payment that is still open, or else the latest one that was paid. */
export function currentPayment<T extends RecordedPayment>(payments: T[]): T | null {
  const open = payments.filter((payment) => payment.status !== "paid");
  // An open payment without a due date is not urgent, so it comes last.
  const byDate = (a: T, b: T) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
  if (open.length > 0) return open.sort(byDate)[0];

  const lastDay = (payment: T) => payment.due_date ?? payment.paid_on ?? "";
  return [...payments].sort((a, b) => lastDay(b).localeCompare(lastDay(a)))[0] ?? null;
}

/** `current` is the payment the ring stands for, when it is not simply the oldest open one. */
export function policyFacts(
  payments: RecordedPayment[],
  frequency?: string | null,
  today: string = dayInIndia(),
  current: RecordedPayment | null = currentPayment(payments)
): PolicyFacts {
  const isSingle = frequency === "single";
  const years = isSingle ? Math.min(1, yearsPaid(payments, frequency)) : yearsPaid(payments, frequency);
  const facts = { years, ...(isSingle && { isSingle }) };
  if (!current) return { ...facts, ring: "none", daysLate: 0 };

  const state = paymentState(current, today);
  if (state === "overdue") return { ...facts, ring: "late", daysLate: daysBetween(current.due_date!, today) };
  return { ...facts, ring: state === "paid" ? "paid" : "upcoming", daysLate: 0 };
}

const RING_RADIUS = 88;
// How far the waves of a ring go in and out, as a part of its radius.
const WAVE = 0.115;
const SMALL_BANDS = 5;
// The seed is solid, so that nobody counts it as a band. Drawings consist only of lines, so it is one wide ring, and a
// line as wide as it is long that fills its middle.
const SEED = { radius: 10, width: 11, middle: 12 };

/**
 * The drawing itself. `size` is how large it will be on screen: a small mark has at most five bands of one line each,
 * a large one shows every year with three fine lines.
 */
export function rosette(facts: PolicyFacts, typeName: string, size: number): Rosette {
  const { waves, color } = insuranceLook(typeName);
  const isSmall = size <= 120;
  const pixel = 200 / size;
  const linesPerBand = isSmall ? 1 : 3;
  const bands = isSmall ? Math.min(facts.years, SMALL_BANDS) : facts.years;
  const lines = bands * linesPerBand;
  const [innermost, room] = isSmall ? [20, 50] : [12, 62];
  // Each ring is turned a little against the one inside it, which gives the engraved look.
  const turn = isSmall ? 0.3 : 0.13;
  // With very many years the lines would run into each other, so they get finer.
  const width = Math.min((isSmall ? 1.15 : 1.05) * pixel, lines > 0 ? (room / lines) * 0.6 : Infinity);

  const strokes: Stroke[] = [];
  for (let line = 0; line < lines; line++) {
    strokes.push({
      d: wavyRing(innermost + (room * (line + 1)) / lines, waves, line * turn),
      part: "band",
      color,
      width,
      year: Math.floor(line / linesPerBand) + 1
    });
  }

  const gap = ringGap(facts);
  if (bands === 0) {
    const middle = new PathWriter(-SEED.middle / 2, 0);
    middle.curveTo(-SEED.middle / 6, 0, SEED.middle / 6, 0, SEED.middle / 2, 0);
    strokes.push(
      { d: middle.d, part: "band", detail: "seed", color, width: SEED.middle },
      { d: wavyRing(SEED.radius, waves, 0), part: "band", detail: "seed", color, width: SEED.width }
    );
    if (gap > 0) strokes.push({ d: wavyRing(RING_RADIUS, waves, 0), part: "ring", detail: "rest", color: "dim", width: 0.7 * pixel });
  }
  strokes.push({
    d: wavyRing(RING_RADIUS, waves, lines * turn, gap),
    part: "ring",
    color: facts.ring === "paid" ? color : facts.ring === "late" ? "late" : "dim",
    width: (isSmall ? 2 : 2.6) * pixel * (facts.ring === "none" ? 0.6 : 1),
    ...(facts.ring === "none" && { isDashed: true })
  });

  return { viewBox: "-100 -100 200 200", strokes, gap };
}

/** Half open while a premium is coming up. Once it is late, the gap widens for two weeks. */
function ringGap({ ring, daysLate }: PolicyFacts): number {
  if (ring === "upcoming") return 0.5;
  if (ring === "late") return Math.min(0.6, 0.14 + daysLate / 30);
  return 0;
}

/**
 * A ring with waves. It starts at the top and leaves out `gap` of itself there. The curves follow the exact slope of the
 * ring, so four of them for each wave look perfectly round, and one ring stays well under a kilobyte.
 */
function wavyRing(radius: number, waves: number, phase: number, gap = 0): string {
  const from = (gap / 2) * 2 * Math.PI;
  const to = (1 - gap / 2) * 2 * Math.PI;
  const parts = Math.max(1, Math.round(waves * 4 * (1 - gap)));
  const step = (to - from) / parts;

  function at(turned: number) {
    const angle = turned - Math.PI / 2;
    const r = radius * (1 + WAVE * Math.cos(waves * angle + phase));
    const slope = -radius * WAVE * waves * Math.sin(waves * angle + phase);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return { x: r * cos, y: r * sin, dx: slope * cos - r * sin, dy: slope * sin + r * cos };
  }

  let last = at(from);
  const path = new PathWriter(last.x, last.y);
  for (let i = 1; i <= parts; i++) {
    const next = at(from + step * i);
    const third = step / 3;
    path.curveTo(
      last.x + last.dx * third,
      last.y + last.dy * third,
      next.x - next.dx * third,
      next.y - next.dy * third,
      next.x,
      next.y
    );
    last = next;
  }
  return gap === 0 ? `${path.d}z` : path.d;
}

/** Three rings with six waves that turn while something is loading, in the same 200 wide space as a rosette. */
export const LOADING_RINGS = [34, 60, 88].map((radius, i) => wavyRing(radius, 6, i * 0.4));

/** "6 days late", or "Due 4 Jan 2027" while it is not. */
export function dueInWords(dueDate: string | null | undefined, today: string = dayInIndia()): string {
  const texts = TEXTS.rosette;
  if (!dueDate) return texts.noDueDate;
  const days = daysBetween(dueDate, today);
  if (days > 0) return days === 1 ? texts.oneDayLate : fill(texts.daysLate, { days });
  return days === 0 ? texts.dueToday : fill(texts.due, { day: formatDate(dueDate) });
}

/** The same as the drawing says, in words: for people who cannot see it, and as the line under a large one. */
export function rosetteInWords(
  facts: PolicyFacts,
  current: RecordedPayment | null,
  today: string = dayInIndia()
): { years: string; ring: string } {
  const texts = TEXTS.rosette;
  const years = yearsInWords(facts);
  if (!current || facts.ring === "none") return { years, ring: texts.noPayments };
  if (facts.ring === "paid") {
    return { years, ring: fill(texts.closed, { amount: formatRupees(current.amount_paid || current.amount_due) }) };
  }
  const when = dueInWords(current.due_date, today);
  const amount = current.amount_due ? formatRupees(amountOwed(current)) : texts.noAmount;
  return { years, ring: fill(texts.open, { amount, when: when.charAt(0).toLowerCase() + when.slice(1) }) };
}

function yearsInWords({ years, isSingle }: PolicyFacts): string {
  const texts = TEXTS.rosette;
  if (isSingle) return years > 0 ? texts.singlePaid : texts.single;
  if (years === 0) return texts.noYear;
  return years === 1 ? texts.oneYear : fill(texts.years, { years });
}
