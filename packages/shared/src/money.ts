// The database column holds at most eight digits before the decimal point.
const MAX_RUPEES = 99_999_999.99;

const PLAIN = /^\d+(\.\d{1,2})?$/;
// 1,50,000 (Indian) or 150,000 (international)
const GROUPED = /^(\d{1,2}(,\d{2})*,\d{3}|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/;

export const AMOUNT_HELP = "Enter an amount in rupees, like 15000 or 15,000.50.";

/** 150000 becomes "₹1,50,000". Paise are shown only when there are any. */
export function formatRupees(amount: number | null | undefined): string {
  if (amount == null) return "—";

  const totalPaise = Math.round(Math.abs(amount) * 100);
  const paise = totalPaise % 100;
  const digits = String((totalPaise - paise) / 100);
  const lastThree = digits.slice(-3);
  const leading = digits.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",");

  return [
    amount < 0 && totalPaise > 0 ? "-" : "",
    "₹",
    leading ? `${leading},${lastThree}` : lastThree,
    paise ? `.${String(paise).padStart(2, "0")}` : ""
  ].join("");
}

/**
 * Reads an amount the way people write it: "15000", "15,000", "₹ 1,50,000.50"
 * or "Rs. 15,000/-". Returns null for anything that is not clearly a positive
 * amount, so a typing mistake is never saved as a different number.
 */
export function parseRupees(text: string): number | null {
  const cleaned = text
    .trim()
    .replace(/^(₹|rs\.?|inr)\s*/i, "")
    .replace(/\s*\/-$/, "");

  if (!PLAIN.test(cleaned) && !GROUPED.test(cleaned)) return null;

  const amount = Number(cleaned.replace(/,/g, ""));
  return amount > 0 && amount <= MAX_RUPEES ? amount : null;
}
