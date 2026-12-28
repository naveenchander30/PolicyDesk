import Link from "next/link";
import { differenceText } from "@policydesk/shared/commission";
import { formatRupees } from "@policydesk/shared/money";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { type CommissionMonth, fetchCommission, fetchInsurers, fetchReceived } from "./commission";
import { CommissionGaps } from "./commission-gaps";
import { monthText } from "./commission-words";
import { ReceivedList } from "./received-list";

type CommissionResultsProps = { from: string; until: string; /** The first days of the months to choose from. */ months: string[] };

export async function CommissionResults({ from, until, months }: CommissionResultsProps) {
  const supabase = await createServerSupabaseClient();
  const [insurers, commission, received] = await Promise.all([
    fetchInsurers(supabase),
    fetchCommission(supabase, from, until),
    fetchReceived(supabase, from, until)
  ]);

  if (insurers.length === 0) {
    return (
      <div className="empty-state">
        <h2>No insurers yet</h2>
        <p>Enter your insurers and their rates, and PolicyDesk works out the commission when you mark a premium as paid.</p>
        <Link href="/commission/rates" className="button">Enter insurers and rates</Link>
      </div>
    );
  }

  const byMonth = new Map<string, CommissionMonth[]>();
  for (const row of commission.months) byMonth.set(row.month, [...(byMonth.get(row.month) ?? []), row]);

  return (
    <>
      <CommissionGaps gaps={commission.gaps} />
      {byMonth.size === 0 && <p className="quiet">No premium was paid and no commission came in between {monthText(from)} and {monthText(until)}.</p>}
      {[...byMonth].sort(([a], [b]) => b.localeCompare(a)).map(([month, rows]) => <Month key={month} month={month} rows={rows} />)}
      <ReceivedList entries={received} insurers={insurers} months={months} />
    </>
  );
}

function Month({ month, rows }: { month: string; rows: CommissionMonth[] }) {
  return (
    <section aria-labelledby={`month-${month}`}>
      <h2 id={`month-${month}`}>{monthText(month)}</h2>
      <div className="table-wrap">
        <table className="rows">
          <thead>
            <tr>
              <th>Insurer</th>
              <th className="amount">Premiums paid</th>
              <th className="amount">Expected</th>
              <th className="amount">Received</th>
              <th className="amount">TDS</th>
              <th>Difference</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.insurer_id}>
                <td className="row-name long-text">{row.insurer_name}</td>
                <td className="is-wide amount">{row.premiums.toLocaleString("en-IN")}</td>
                <td className="is-wide amount">{formatRupees(row.expected)}</td>
                <td className="row-amount amount">{formatRupees(row.received)}</td>
                <td className="is-wide amount">{formatRupees(row.tds)}</td>
                {/* Not in the colour of what is late, because insurers pay weeks after the month. */}
                <td className="row-note"><i>{differenceText(row.difference)}</i></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
