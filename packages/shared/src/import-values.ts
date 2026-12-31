// Reads the cells of a spreadsheet the way agents in India fill them in. Whatever
// is not clear is reported with a text for the agent, and never guessed.
import { formatDate, isDay } from "./dates";
import { parseRupees } from "./money";
import { fill, TEXTS } from "./texts";

/**
 * A cell of a CSV or Excel file. Excel knows numbers and days; in a CSV file everything is text.
 * "noResult" is a formula whose result the file does not hold.
 */
export type Cell = string | number | { day: string } | { noResult: true } | null;

/** The most that Excel keeps in one cell. */
export const LONGEST_CELL = 32_767;

/** A day in Excel whose day and month may be swapped, as it is and as it would be. */
export type SwappedDay = { shown: string; swapped: string };

export type Read<T> = {
  value: T | null;
  problem?: string;
  /** Set when the only problem is that the agent has not said yet whether Excel swapped day and month. */
  maybeSwapped?: SwappedDay;
  note?: string;
};

export type Frequency = "monthly" | "quarterly" | "half_yearly" | "yearly" | "single";

const texts = TEXTS.import;

/** Entries that people make to say that there is nothing. */
const NOTHING = /^(-+|—|–|n\.?\s?\/?a\.?|nil|none|null|#n\/a)$/i;

/** The text of a cell in one line, or "" when it is empty. */
export function textOf(cell: Cell | undefined): string {
  if (cell == null) return "";
  if (typeof cell === "object") return "day" in cell ? cell.day : "";
  // Only from 1e21 on does a number turn into "1e+21". The long way is slow.
  if (typeof cell === "number") return Number.isInteger(cell) && Math.abs(cell) >= 1e21 ? cell.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 0 }) : String(cell);
  // An export puts an apostrophe before anything that a spreadsheet would run as a formula.
  const text = cell.replace(/^'(?=[\s']*[=+\-@＝＋－＠])/, "");
  return text
    // eslint-disable-next-line no-control-regex -- the database refuses these characters
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/[\s\u00a0]+/g, " ")
    .trim()
    // Half an emoji.
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "");
}

/** What is shown of a cell in a problem. The whole text could be very long, and stands in the file. */
const shown = (text: string) => (text.length > 60 ? `${[...text.slice(0, 60)].slice(0, -1).join("")}…` : text);

const isNothing = (text: string) => text === "" || NOTHING.test(text);

/** Text, or null when the cell is empty or says so. */
export function readText(cell: Cell | undefined, field: string, most = 500): Read<string> {
  const text = textOf(cell);
  if (isNothing(text)) return { value: null };
  if (text.length > most) return { value: null, problem: fill(texts.tooLong, { field, most }) };
  return { value: text };
}

/** Spreadsheets shorten long numbers to 9.87654E+09, and keep only 15 digits of any number. */
const SHORTENED = /^\d(\.\d+)?e\+\d{2,3}$/i;

/** A phone or policy number. */
export function readNumber(cell: Cell | undefined, field: string): Read<string> {
  const isTooLong = typeof cell === "number" && Math.abs(cell) >= 1e15;
  const read = readText(cell, field, 100);
  if (isTooLong || (read.value && SHORTENED.test(read.value))) {
    return { value: null, problem: fill(texts.numberShortened, { text: shown(textOf(cell)) }) };
  }
  return read;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

type DateParts = { day: number; month: number; year: number };

const yearOf = (text: string, thisYear: number) => {
  if (text.length === 4) return Number(text);
  // 98 is 1998 and 35 is 2035: at most 30 years ahead, as a policy can run that long.
  const year = Number(text) + 2000;
  return year > thisYear + 30 ? year - 100 : year;
};

function datePartsOf(text: string, thisYear: number): (DateParts & { isNumeric: boolean }) | null {
  let found = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ][\d:.]+(?:Z|[+-]\d\d:?\d\d)?)?$/.exec(text);
  if (found) return { year: Number(found[1]), month: Number(found[2]), day: Number(found[3]), isNumeric: false };

  found = /^(\d{1,2})\s?[-/. ]\s?(\d{1,2})\s?[-/. ]\s?(\d{4}|\d{2})(?: [\d:.]+(?: ?[ap]m)?)?$/i.exec(text);
  if (found) return { day: Number(found[1]), month: Number(found[2]), year: yearOf(found[3], thisYear), isNumeric: true };

  found = /^(\d{1,2})(?:st|nd|rd|th)?[-/., ]*([a-z]{3,9})\.?[-/., ]*(\d{4}|\d{2})$/i.exec(text);
  const isMonthFirst = !found;
  found ??= /^([a-z]{3,9})\.?[-/., ]*(\d{1,2})(?:st|nd|rd|th)?[-/., ]+(\d{4}|\d{2})$/i.exec(text);
  if (!found) return null;
  const [day, name] = isMonthFirst ? [found[2], found[1]] : [found[1], found[2]];
  const month = MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  return month > 0 ? { day: Number(day), month, year: yearOf(found[3], thisYear), isNumeric: false } : null;
}

const write = ({ year, month, day }: DateParts) =>
  `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export type ExcelDates = "right" | "swapped";

export type DateRules = {
  /** The agent said that the dates of this sheet are written month/day/year. */
  monthFirst: boolean;
  /** Some date in this column can only be month/day/year, so the others may be too. */
  isMixed?: boolean;
  /**
   * Excel turned some dates of this column into days of its own and left others as text. That happens when it
   * expects another order, and then those it did turn have day and month swapped. The agent has to say.
   */
  isHalfText?: boolean;
  /** What the agent said about the days that Excel made of the dates of this sheet. */
  excelDates?: ExcelDates;
  thisYear: number;
};

/** Whether a cell is a date that only makes sense as month/day/year, such as 12/25/2026. */
export function isMonthFirstOnly(cell: Cell | undefined): boolean {
  const parts = datePartsOf(textOf(cell), 2000);
  return parts !== null && parts.isNumeric && parts.month > 12 && parts.month <= 31 && parts.day <= 12;
}

/** Whether a cell is a date in digits that is still text, such as 25/12/2026. */
export function isTextDate(cell: Cell | undefined): boolean {
  return typeof cell === "string" && datePartsOf(textOf(cell), 2000)?.isNumeric === true;
}

/** The number of days since 1900 that Excel shows as a date. */
const isDayNumber = (cell: Cell | undefined): cell is number =>
  typeof cell === "number" && Number.isInteger(cell) && cell > 20_000 && cell < 80_000;

/** The day that Excel knows, in a cell that it shows as a date or as a plain number. */
const excelDay = (cell: Cell | undefined): string | null => {
  if (isDayNumber(cell)) return new Date(Date.UTC(1899, 11, 30 + cell)).toISOString().slice(0, 10);
  return cell && typeof cell === "object" && "day" in cell && isDay(cell.day) ? cell.day : null;
};

export const isExcelDate = (cell: Cell | undefined) => excelDay(cell) !== null;

/** Reads a date. India writes the day first. */
export function readDate(cell: Cell | undefined, rules: DateRules): Read<string> {
  const text = textOf(cell);
  if (isNothing(text)) return { value: null };

  const quoted = shown(text);
  let day = excelDay(cell);
  if (day) {
    const [year, month, dayOfMonth] = day.split("-");
    const canBeSwapped = Number(dayOfMonth) <= 12 && dayOfMonth !== month;
    const swapped = `${year}-${dayOfMonth}-${month}`;
    if (canBeSwapped && rules.excelDates === "swapped") day = swapped;
    else if (canBeSwapped && rules.isHalfText && !rules.excelDates) {
      return { value: null, problem: fill(texts.dateMaybeSwapped, { day: formatDate(day) }), maybeSwapped: { shown: day, swapped } };
    }
  } else {
    const parts = datePartsOf(text, rules.thisYear);
    if (!parts) return { value: null, problem: fill(texts.dateUnreadable, { text: quoted }) };
    if (parts.isNumeric && rules.monthFirst) [parts.day, parts.month] = [parts.month, parts.day];
    else if (parts.isNumeric && isMonthFirstOnly(cell)) return { value: null, problem: fill(texts.dateMonthFirst, { text: quoted }) };
    else if (parts.isNumeric && rules.isMixed && parts.day <= 12 && parts.day !== parts.month) {
      return { value: null, problem: fill(texts.dateUnclear, { text: quoted }) };
    }
    day = write(parts);
    if (!isDay(day)) return { value: null, problem: fill(texts.dateNotReal, { text: quoted }) };
  }
  if (day < "1950-01-01" || day > "2150-12-31") return { value: null, problem: fill(texts.dateFarAway, { day: quoted }) };
  // It could also be an amount in the wrong column.
  if (isDayNumber(cell)) return { value: day, note: fill(texts.dateFromNumber, { text, day: formatDate(day) }) };
  return { value: day };
}

/** Reads rupees. Zero is allowed only where nothing may have been received. */
export function readAmount(cell: Cell | undefined, { allowZero = false } = {}): Read<number> {
  const text = textOf(cell);
  if (isNothing(text)) return { value: null };
  // Excel's own sums can be off by a tiny fraction: 1249.9999999999998
  const rounded = typeof cell === "number" ? Math.round(cell * 100) / 100 : null;
  const plain = rounded !== null && Math.abs(rounded - (cell as number)) < 1e-6 ? rounded.toFixed(2) : text;
  if (allowZero && /^(₹|rs\.?|inr)?\s*0+(\.0{1,2})?(\s*\/-)?$/i.test(plain)) return { value: 0 };
  const amount = parseRupees(plain);
  return amount === null ? { value: null, problem: fill(texts.amountUnreadable, { text: shown(text) }) } : { value: amount };
}

/** Lower case, with nothing but letters and digits of any script. */
export const keyOf = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

// LIC writes the frequency ("mode") as YLY, HLY, QLY, MLY, and SSS when an
// employer pays monthly from the salary.
const FREQUENCIES: Record<Frequency, string> = {
  monthly: "monthly month mly mthly permonth everymonth 1month sss monthlyecs monthlynach nachmonthly m मासिक",
  quarterly: "quarterly quarter qly qtly qtrly 3months 3monthly threemonthly everyquarter q तिमाही त्रैमासिक",
  half_yearly: "halfyearly halfyear hly hyly semiannual semiannually biannual 6months 6monthly sixmonthly halfyrly h छमाही अर्धवार्षिक",
  yearly: "yearly year yly annual annually peryear everyyear 1year 12months 12monthly yrly y वार्षिक सालाना",
  single: "single singlepremium onetime once sp एकल"
};

const POLICY_STATUSES = {
  active: "active inforce live running current existing yes चालू",
  inactive: "inactive lapsed lapse surrendered surrender matured maturity cancelled canceled expired closed discontinued no बंद"
};

const PAYMENT_STATUSES = {
  paid: "paid received done yes collected cleared जमा भुगतान",
  pending: "pending unpaid due overdue notpaid no open outstanding balance बाकी"
};

/** Every way of writing a choice, with the choice it stands for. Made once, as every cell of a column asks for it. */
const waysToWrite = <Choice extends string>(choices: Record<Choice, string>) =>
  new Map((Object.keys(choices) as Choice[]).reverse().flatMap((choice) => choices[choice].split(" ").map((word) => [keyOf(word), choice] as const)));
const FREQUENCY_WORDS = waysToWrite(FREQUENCIES);
const POLICY_STATUS_WORDS = waysToWrite(POLICY_STATUSES);
const PAYMENT_STATUS_WORDS = waysToWrite(PAYMENT_STATUSES);

function readChoice<Choice extends string>(cell: Cell | undefined, words: Map<string, Choice>, unknown: string): Read<Choice> {
  const text = textOf(cell);
  if (isNothing(text)) return { value: null };
  const value = words.get(keyOf(text));
  return value ? { value } : { value: null, problem: fill(unknown, { text: shown(text) }) };
}

export const readFrequency = (cell: Cell | undefined) => readChoice(cell, FREQUENCY_WORDS, texts.frequencyUnknown);
export const readPolicyStatus = (cell: Cell | undefined) => readChoice(cell, POLICY_STATUS_WORDS, texts.statusUnknown);
export const readPaymentStatus = (cell: Cell | undefined) => readChoice(cell, PAYMENT_STATUS_WORDS, texts.statusUnknown);
