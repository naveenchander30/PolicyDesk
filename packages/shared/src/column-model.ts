// A very small neural network that works out what a column of a spreadsheet is, from its heading and from the values
// below it. It learned from invented sheets only (packages/shared/model), runs wherever PolicyDesk runs, and sends
// nothing anywhere. It only says which column is which. What the cells say is read by import-values.ts.
import type { Field, ImportKind } from "./import-fields";
import {
  type Cell, isTextDate, readAmount, readDate, readFrequency, readPaymentStatus, readPolicyStatus, textOf
} from "./import-values";

export const CLASSES = [
  "clientName", "phone", "email", "notes", "insuranceType", "insurer", "vehicleNumber", "policyNumber", "signedOn", "startsOn", "expiresOn",
  "premium", "frequency", "dueDate", "lastPremiumOn", "policyStatus", "amountDue", "paymentStatus", "amountPaid", "paidOn", "other"
] as const satisfies readonly (Field | "other")[];
export type Class = (typeof CLASSES)[number];

export const BUCKETS = 2048;
export const HIDDEN = 32;
const KINDS: ImportKind[] = ["clients", "policies", "payments"];

const LONGEST_HEADING = 200;
const VALUES_TO_READ = 40;

/** What the network is given: which pieces the heading has, and what the values look like. */
export type Input = { pieces: number[]; look: number[] };

/** FNV-1a: turns a piece of a heading into one of the numbers that the network knows. */
function bucketOf(piece: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < piece.length; i++) hash = Math.imul(hash ^ piece.charCodeAt(i), 0x01000193);
  return (hash >>> 0) % BUCKETS;
}

/** Words, pairs of words and groups of letters. A typing mistake or a short form changes only some of them. */
function piecesOf(heading: Cell | undefined): number[] {
  if (typeof heading === "string" && heading.length > LONGEST_HEADING) return [];
  const words = textOf(heading)
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
  const pieces = new Set<string>();
  words.forEach((word, i) => {
    pieces.add(`=${word}`);
    if (i > 0) pieces.add(`${words[i - 1]} ${word}`);
    const framed = `<${word}>`;
    for (const size of [2, 3, 4]) for (let at = 0; at + size <= framed.length; at++) pieces.add(framed.slice(at, at + size));
  });
  return [...new Set([...pieces].map(bucketOf))];
}

const TYPE_WORDS = /\b(motor|car|bike|two ?wheeler|vehicle|health|mediclaim|life|term|ulip|endowment|money ?back|travel|fire|marine|home|accident|pa|gmc|wc|burglary|pension|child|savings?|tp|comprehensive|third party|floater|shop|liability)\b/i;
const COMPANY_WORDS = /\b(insurance|assurance|ltd|limited|co|company|general|lic|gic|bank|ergo|lombard|allianz|national|oriental|bharat)\b/i;
const TITLES = /^(mr|mrs|ms|dr|smt|shri|sri|m\/s)\b/i;
const VEHICLE = /^[a-z]{2}[\s-]?\d{1,2}[\s-]?[a-z]{0,3}[\s-]?\d{3,4}$/i;
const RULES = { monthFirst: false, thisYear: 2026 };

const dayOf = (cell: Cell): string | null => {
  if (cell && typeof cell === "object") return "day" in cell ? cell.day : null;
  if (typeof cell !== "string" || !/\d/.test(cell)) return null;
  return readDate(cell.slice(0, 40), RULES).value ?? (isTextDate(cell.slice(0, 40)) ? "?" : null);
};

/** What one value looks like, as yes or no. */
const LOOKS: ((text: string, is: { day: boolean; amount: boolean; digits: string }) => boolean)[] = [
  (_, { day }) => day,
  (text, { digits }) => /^[+()\d\s/,-]+$/.test(text) && /^(91|0)?[6-9]\d{9}$/.test(digits.slice(0, 12)),
  (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text),
  (text) => VEHICLE.test(text),
  (_, { amount }) => amount,
  (text) => /₹|\brs\b|\/-|\d,\d{3}/i.test(text),
  (text) => /^\d{1,2}$/.test(text),
  (text) => /^\d{3,4}$/.test(text),
  (text) => /^\d{5,6}$/.test(text),
  (text) => /^\d{7,}$/.test(text),
  (text) => /[a-z]/i.test(text) && /\d/.test(text) && !text.includes(" "),
  (text) => /[-/]/.test(text) && /\d/.test(text),
  (text) => /^[\p{L}\p{M}\s.&'/()-]+$/u.test(text),
  (text) => text.split(" ").length === 1,
  (text) => /^\S+\s\S+(\s\S+)?$/.test(text),
  (text) => text.split(" ").length > 3,
  (text) => text.length > 25,
  (text) => TITLES.test(text),
  (text) => TYPE_WORDS.test(text),
  (text) => COMPANY_WORDS.test(text),
  (text) => text.length < 20 && readFrequency(text).value !== null,
  (text) => text.length < 20 && readPolicyStatus(text).value !== null,
  (text) => text.length < 20 && readPaymentStatus(text).value !== null,
  (text) => text.includes(",") && /\p{L}/u.test(text)
];

/** Has values, how many are filled, how many differ, earliest and latest date, largest amount, counts up, and the kind of sheet. */
export const LOOK = LOOKS.length + 7 + KINDS.length;

const share = <T>(items: T[], is: (item: T, i: number) => boolean) => (items.length ? items.filter(is).length / items.length : 0);

/** Everything the network is told about each column. `rows` are the cells below the headings. */
export function describeColumns(headings: Cell[], rows: Cell[][], kind: ImportKind): Input[] {
  const width = headings.length;
  // Empty rows between two groups say nothing.
  const read = rows.filter((cells) => cells.some((cell) => textOf(cell))).slice(0, VALUES_TO_READ).map((cells) =>
    Array.from({ length: width }, (_, i) => {
      const cell = shorten(cells[i] ?? null);
      const text = textOf(cell);
      const day = text ? dayOf(cell) : null;
      const amount = day === null && /\d/.test(text) ? readAmount(cell).value : null;
      return { text, day, amount, is: { day: day !== null, amount: amount !== null, digits: text.replace(/\D/g, "") } };
    })
  );

  return Array.from({ length: width }, (_, i) => {
    const values = read.map((cells) => cells[i]).filter(({ text }) => text);
    const dated = read.filter((cells) => cells[i].day !== null && cells.filter(({ day }) => day).length > 1);
    const priced = read.filter((cells) => cells[i].amount !== null && cells.filter(({ amount }) => amount !== null).length > 1);
    const numbers = values.map(({ text }) => Number(text));
    return {
      pieces: piecesOf(headings[i]),
      look: [
        ...LOOKS.map((looks) => share(values, ({ text, is }) => looks(text, is))),
        values.length > 0 ? 1 : 0,
        share(read, (cells) => cells[i].text !== ""),
        values.length ? new Set(values.map(({ text }) => text)).size / values.length : 0,
        share(dated, (cells) => cells.every(({ day }) => day === null || day >= cells[i].day!)),
        share(dated, (cells) => cells.every(({ day }) => day === null || day <= cells[i].day!)),
        share(priced, (cells) => cells.every(({ amount }) => amount === null || amount <= cells[i].amount!)),
        numbers.length > 2 ? share(numbers.slice(1), (number, at) => number === numbers[at] + 1) : 0,
        ...KINDS.map((other) => (other === kind ? 1 : 0))
      ]
    };
  });
}

const shorten = (cell: Cell): Cell => (typeof cell === "string" && cell.length > 80 ? cell.slice(0, 80) : cell);

/** The numbers that the network learned, one after the other. */
export type Weights = {
  /** BUCKETS × HIDDEN */ pieces: ArrayLike<number>;
  /** LOOK × HIDDEN */ look: ArrayLike<number>;
  /** HIDDEN */ start: ArrayLike<number>;
  /** HIDDEN × CLASSES */ out: ArrayLike<number>;
  /** CLASSES */ outStart: ArrayLike<number>;
};

/** How likely each meaning is. They add up to 1. */
export function run({ pieces, look }: Input, weights: Weights): { hidden: Float64Array; chances: Float64Array } {
  const hidden = Float64Array.from(weights.start);
  // Long headings have more pieces, and should not shout louder for it.
  const scale = pieces.length ? 1 / Math.sqrt(pieces.length) : 0;
  for (const piece of pieces) for (let h = 0; h < HIDDEN; h++) hidden[h] += scale * weights.pieces[piece * HIDDEN + h];
  look.forEach((value, i) => {
    if (value) for (let h = 0; h < HIDDEN; h++) hidden[h] += value * weights.look[i * HIDDEN + h];
  });
  for (let h = 0; h < HIDDEN; h++) hidden[h] = Math.max(0, hidden[h]);

  const chances = Float64Array.from(weights.outStart);
  for (let h = 0; h < HIDDEN; h++) if (hidden[h]) for (let c = 0; c < CLASSES.length; c++) chances[c] += hidden[h] * weights.out[h * CLASSES.length + c];
  const top = Math.max(...chances);
  let sum = 0;
  for (let c = 0; c < CLASSES.length; c++) sum += chances[c] = Math.exp(chances[c] - top);
  for (let c = 0; c < CLASSES.length; c++) chances[c] /= sum;
  return { hidden, chances };
}
