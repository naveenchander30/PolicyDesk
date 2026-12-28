import { dayInIndia, isDay } from "./dates";
import { formatRupees } from "./money";
import { fill, TEXTS } from "./texts";

const texts = TEXTS.commission;

export type CommissionRate = { first_year_rate: number | null; renewal_rate: number | null; gst_percent: number | null };

/** One text per field that cannot be saved. */
export function checkCommissionRate(rate: CommissionRate): Partial<Record<keyof CommissionRate, string>> {
  const isPercent = (value: number | null) => value !== null && value >= 0 && value <= 100;
  const fields = ["first_year_rate", "renewal_rate", "gst_percent"] as const;
  return Object.fromEntries(fields.filter((field) => !isPercent(rate[field])).map((field) => [field, texts.rateWrong]));
}

/** What an insurer paid. `for_month` is the first day of the month it was paid for, `amount` is before TDS. */
export type CommissionReceived = {
  insurer_id: string | null;
  received_on: string | null;
  for_month: string | null;
  amount: number | null;
  tds: number | null;
};

export function checkCommissionReceived(
  entry: CommissionReceived,
  today: string = dayInIndia()
): Partial<Record<keyof CommissionReceived, string>> {
  const problems: Partial<Record<keyof CommissionReceived, string>> = {};
  const { amount, tds } = entry;
  if (!entry.insurer_id) problems.insurer_id = texts.insurerMissing;
  if (!isDay(entry.for_month) || !entry.for_month.endsWith("-01")) problems.for_month = texts.monthMissing;
  if (!isDay(entry.received_on)) problems.received_on = texts.dayMissing;
  else if (entry.received_on > today) problems.received_on = texts.dayLater;
  if (amount === null || !Number.isFinite(amount) || amount === 0) problems.amount = texts.amountMissing;
  else if (tds === null || !(tds >= 0 && tds <= Math.max(amount, 0))) problems.tds = texts.tdsWrong;
  return problems;
}

/** "₹30 less than expected" */
export function differenceText(difference: number): string {
  // Half a paisa is only the way computers count.
  if (Math.abs(difference) < 0.005) return texts.even;
  return fill(difference < 0 ? texts.less : texts.more, { amount: formatRupees(Math.abs(difference)) });
}

/** Why the commission of a paid premium is not known. */
export function commissionGapText(missing: "insurer" | "rate" | "start" | "outdated"): string {
  return { insurer: texts.missingInsurer, rate: texts.missingRate, start: texts.missingStart, outdated: texts.missingOutdated }[missing];
}
