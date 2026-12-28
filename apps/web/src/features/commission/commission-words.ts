import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import type { CommissionChange, SavedRate } from "./commission";

/** "Dec 2026" */
export const monthText = (day: string): string => formatDate(`${day.slice(0, 7)}-01`).split(" ").slice(1).join(" ");

/** The first days of the last months, the latest first. */
export function lastMonths(today: string, count = 36): string[] {
  const latest = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  return Array.from({ length: count }, (_, i) => {
    const month = latest - i;
    return `${Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, "0")}-01`;
  });
}

/** The months of the address, or the last six. The earlier one always comes first. */
export function monthsOf(from: unknown, until: unknown, months: string[]): { from: string; until: string } {
  const known = (value: unknown) => months.find((month) => month.slice(0, 7) === value);
  const chosen = [known(from) ?? months[5], known(until) ?? months[0]].sort();
  return { from: chosen[0], until: chosen[1] };
}

/** What a change of a policy does to commission that is noted, with the first premium as the example. Null when nothing. */
export function commissionChangesInWords(all: CommissionChange[]): string | null {
  // With one rate for every year, a premium can move to another year and still bring the same.
  const changes = all.filter(({ before, after }) => before?.amount !== after?.amount);
  if (changes.length === 0) return null;
  const [{ before, after, amount_paid, paid_on }] = changes;
  const amount = (noted: CommissionChange["before"]) => (noted ? formatRupees(noted.amount) : "not known");
  const year = after ? ` (${after.is_first_year ? "first" : "renewal"} year)` : "";
  const premiums = changes.length === 1 ? "1 paid premium" : `${changes.length} paid premiums`;
  const more = changes.length > 1 ? `, and ${changes.length - 1} more` : "";
  return `Changes the commission of ${premiums}: ${amount(before)} → ${amount(after)}${year} for ${formatRupees(amount_paid)} paid on ${formatDate(paid_on)}${more}.`;
}

type Percents = Pick<SavedRate, "first_year_rate" | "renewal_rate" | "gst_percent">;

/** "15% in the first year, 5% after that" */
export function rateInWords({ first_year_rate, renewal_rate, gst_percent }: Percents): string {
  const rates = first_year_rate === renewal_rate ? `${renewal_rate}% every year` : `${first_year_rate}% in the first year, ${renewal_rate}% after that`;
  return gst_percent > 0 ? `${rates}, with ${gst_percent}% GST in the premiums` : rates;
}

/** "12.5" and "12.5 %". Null for anything else, so that a typing mistake is never saved as another number. */
export function parsePercent(text: string): number | null {
  const cleaned = text.trim().replace(/\s*%$/, "");
  return /^\d{1,3}(\.\d{1,3})?$/.test(cleaned) ? Number(cleaned) : null;
}

/** The rate that counts for a policy: its own, or that of its insurer for the type of insurance, or for everything. */
export function rateFor(rates: SavedRate[], policy: { id: string; insurer_id?: string | null; insurance_type_id: string }): SavedRate | undefined {
  const ofInsurer = rates.filter(({ insurer_id }) => insurer_id !== null && insurer_id === policy.insurer_id);
  return (
    rates.find(({ policy_id }) => policy_id === policy.id) ??
    ofInsurer.find(({ insurance_type_id }) => insurance_type_id === policy.insurance_type_id) ??
    ofInsurer.find(({ insurance_type_id }) => insurance_type_id === null)
  );
}
