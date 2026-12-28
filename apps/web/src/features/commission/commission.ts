import type { SupabaseClient } from "@supabase/supabase-js";
import type { CommissionRate, CommissionReceived } from "@policydesk/shared/commission";
import { monthRange, addDays } from "@policydesk/shared/dates";
import { fetchAllRows } from "@/lib/database";
import type { PolicyInput } from "@/features/policies/policy.types";

// These work with the browser's client and the server's.

export type Insurer = { id: string; name: string };

/** For one policy, or for an insurer with or without a type of insurance. */
export type RateFor = { policy_id: string } | { insurer_id: string; insurance_type_id: string | null };
export type SavedRate = {
  id: string;
  policy_id: string | null;
  insurer_id: string | null;
  insurance_type_id: string | null;
  first_year_rate: number;
  renewal_rate: number;
  gst_percent: number;
};

export type CommissionMonth = {
  insurer_id: string;
  insurer_name: string;
  /** Its first day. */
  month: string;
  premiums: number;
  expected: number;
  /** Before TDS. */
  received: number;
  tds: number;
  /** Below zero when less came in than expected. */
  difference: number;
};

export type CommissionGap = {
  payment_id: string;
  policy_id: string;
  policy_number: string | null;
  client_id: string;
  client_name: string;
  insurance_type: string;
  insurer_name: string | null;
  paid_on: string;
  amount_paid: number;
  missing: "insurer" | "rate" | "start" | "outdated";
};

/** Whole months, from the first day of `from` to the last day of `until`. */
const wholeMonths = (from: string, until: string) => ({
  p_from: monthRange(from).start,
  p_until: addDays(monthRange(until).nextStart, -1)
});

export async function fetchInsurers(supabase: SupabaseClient): Promise<Insurer[]> {
  return fetchAllRows((from, to) =>
    supabase.from("insurers").select("id, name", { count: "exact" }).order("name").order("id").range(from, to)
  );
}

export async function fetchRates(supabase: SupabaseClient): Promise<SavedRate[]> {
  return fetchAllRows((from, to) =>
    supabase
      .from("commission_rates")
      .select("id, policy_id, insurer_id, insurance_type_id, first_year_rate, renewal_rate, gst_percent", { count: "exact" })
      .order("id")
      .range(from, to)
  );
}

/** Adds the rate, or changes the one that is there. Premiums that are paid already keep theirs. */
export async function saveRate(supabase: SupabaseClient, what: RateFor, rate: CommissionRate): Promise<void> {
  let query = supabase.from("commission_rates").update(rate);
  for (const [column, value] of Object.entries(what)) query = value === null ? query.is(column, null) : query.eq(column, value);
  const { data, error } = await query.select("id");
  if (error) throw error;
  if (data.length > 0) return;
  const { error: insertError } = await supabase.from("commission_rates").insert({ ...what, ...rate });
  if (insertError) throw insertError;
}

/**
 * Notes the commission of premiums paid since a day that have none yet. With `replace`, the others get the
 * rate of today as well: only when the agent says that the earlier rate was wrong. Answers with how many.
 */
export async function applyRates(supabase: SupabaseClient, since: string, replace = false): Promise<number> {
  const { data, error } = await supabase.rpc("apply_commission_rates", { p_since: since, p_replace: replace });
  if (error) throw error;
  return data;
}

type Noted = { rate: number; is_first_year: boolean; amount: number };

/** The commission of a paid premium that a change of its policy corrects. Null when none is noted. */
export type CommissionChange = {
  payment_id: string;
  due_date: string | null;
  paid_on: string;
  amount_paid: number;
  before: Noted | null;
  after: Noted | null;
};

/**
 * What another start date, insurer, type or earlier policy would do to commission that is noted already. Asks the
 * database, which tries the change and takes it back.
 */
export async function previewCommission(supabase: SupabaseClient, policy: Partial<PolicyInput> & { id: string }): Promise<CommissionChange[]> {
  const { data, error } = await supabase.rpc("preview_commission", { p_policy: policy });
  if (error) throw error;
  return data;
}

/** The comparison and what is missing in it belong together: without the gaps, "expected" looks complete and is not. */
export async function fetchCommission(
  supabase: SupabaseClient,
  from: string,
  until: string
): Promise<{ months: CommissionMonth[]; gaps: CommissionGap[] }> {
  const range = wholeMonths(from, until);
  const [months, gaps] = await Promise.all([
    fetchAllRows<CommissionMonth>((first, last) => supabase.rpc("commission_summary", range, { count: "exact" }).range(first, last)),
    fetchAllRows<CommissionGap>((first, last) => supabase.rpc("commission_gaps", range, { count: "exact" }).range(first, last))
  ]);
  return { months, gaps };
}

export type ReceivedEntry = CommissionReceived & { id: string; notes: string | null; insurers: { name: string } };

/** What came in for these months, latest first. */
export async function fetchReceived(supabase: SupabaseClient, from: string, until: string): Promise<ReceivedEntry[]> {
  const { p_from, p_until } = wholeMonths(from, until);
  return fetchAllRows<ReceivedEntry>((first, last) =>
    supabase
      .from("commission_received")
      .select("id, insurer_id, received_on, for_month, amount, tds, notes, insurers(name)", { count: "exact" })
      .gte("for_month", p_from)
      .lte("for_month", p_until)
      .order("received_on", { ascending: false })
      .order("id")
      .range(first, last)
      .overrideTypes<ReceivedEntry[], { merge: false }>()
  );
}
