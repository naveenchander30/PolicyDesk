import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { supabase } from "@/lib/supabase";
import type { PolicyInput } from "./policy.types";

type Noted = { is_first_year: boolean; amount: number };
type CommissionChange = { paid_on: string; amount_paid: number; before: Noted | null; after: Noted | null };

/** What other dates or another type would do to the commission that is noted for this policy already. */
export async function previewCommission(
  policy: Partial<PolicyInput> & { id?: string },
  signal: AbortSignal,
): Promise<CommissionChange[]> {
  const { data, error } = await supabase.rpc("preview_commission", { p_policy: policy }).abortSignal(signal);
  if (error) throw error;
  return data;
}

/** With the first premium as the example. Null when no amount changes. */
export function commissionChangesInWords(all: CommissionChange[]): string | null {
  const changes = all.filter(({ before, after }) => before?.amount !== after?.amount);
  if (changes.length === 0) return null;
  const [{ before, after, amount_paid, paid_on }] = changes;
  const amount = (noted: Noted | null) => (noted ? formatRupees(noted.amount) : "not known");
  const year = after ? ` (${after.is_first_year ? "first" : "renewal"} year)` : "";
  const premiums = changes.length === 1 ? "1 paid premium" : `${changes.length} paid premiums`;
  const more = changes.length > 1 ? `, and ${changes.length - 1} more` : "";
  return `Changes the commission of ${premiums}: ${amount(before)} → ${amount(after)}${year} for ${formatRupees(amount_paid)} paid on ${formatDate(paid_on)}${more}.`;
}
