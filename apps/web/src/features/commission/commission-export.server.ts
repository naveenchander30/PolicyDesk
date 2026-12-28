import type { SupabaseClient } from "@supabase/supabase-js";
import { commissionGapText } from "@policydesk/shared/commission";
import { fetchAllRows } from "@/lib/database";
import type { WrittenTable } from "@/lib/tables/table";
import { writeXlsx } from "@/lib/tables/xlsx";
import { fetchCommission, fetchReceived } from "./commission";

type ExpectedRow = {
  earned_on: string; premium: number; gst_percent: number; rate: number; is_first_year: boolean; amount: number;
  insurers: { name: string };
  policies: { policy_number: string | null; clients: { name: string }; insurance_types: { name: string } };
};

/** An Excel file with the comparison, both sides of it, and what is missing. From the first to the last day given. */
export async function exportCommission(supabase: SupabaseClient, from: string, until: string): Promise<Uint8Array<ArrayBuffer>> {
  const { months, gaps } = await fetchCommission(supabase, from, until);
  const received = await fetchReceived(supabase, from, until);
  const expected = await fetchAllRows<ExpectedRow>((first, last) =>
    supabase
      .from("commission_expected")
      .select(
        "earned_on, premium, gst_percent, rate, is_first_year, amount, insurers(name), policies(policy_number, clients(name), insurance_types(name))",
        { count: "exact" }
      )
      .gte("earned_on", from)
      .lte("earned_on", until)
      .order("earned_on")
      .order("payment_id")
      .range(first, last)
      .overrideTypes<ExpectedRow[], { merge: false }>()
  );

  const tables: WrittenTable[] = [
    {
      name: "Comparison",
      headings: ["Month", "Insurer", "Premiums", "Expected", "Received", "TDS", "Difference"],
      rows: months.map((m) => [m.month.slice(0, 7), m.insurer_name, String(m.premiums), m.expected, m.received, m.tds, m.difference])
    },
    {
      name: "Expected",
      headings: ["Paid on", "Client", "Insurance type", "Policy number", "Insurer", "Premium", "GST in it (%)", "Rate (%)", "Year", "Commission"],
      rows: expected.map((e) => [
        { day: e.earned_on }, e.policies.clients.name, e.policies.insurance_types.name, e.policies.policy_number, e.insurers.name,
        e.premium, String(e.gst_percent), String(e.rate), e.is_first_year ? "First" : "Renewal", e.amount
      ])
    },
    {
      name: "Received",
      headings: ["Received on", "For month", "Insurer", "Commission", "TDS", "Paid out", "Notes"],
      rows: received.map((r) => [
        { day: r.received_on! }, r.for_month!.slice(0, 7), r.insurers.name, r.amount, r.tds, Math.round((r.amount! - r.tds!) * 100) / 100, r.notes
      ])
    },
    {
      name: "Not known",
      headings: ["Paid on", "Client", "Insurance type", "Policy number", "Insurer", "Premium", "Why"],
      rows: gaps.map((g) => [
        { day: g.paid_on }, g.client_name, g.insurance_type, g.policy_number, g.insurer_name, g.amount_paid, commissionGapText(g.missing)
      ])
    }
  ];
  return writeXlsx(tables);
}
