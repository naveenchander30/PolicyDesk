import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { dayInIndia } from "@policydesk/shared/dates";
import { Loading } from "@/components/loading";
import { CommissionResults } from "@/features/commission/commission-results";
import { lastMonths, monthsOf, monthText } from "@/features/commission/commission-words";

export const metadata: Metadata = { title: "Commission" };

export default async function CommissionPage({
  searchParams
}: {
  searchParams: Promise<Record<"from" | "until", string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const months = lastMonths(dayInIndia());
  const { from, until } = monthsOf(params.from, params.until, months);

  const choice = (name: string, label: string, value: string) => (
    <label>
      <span>{label}</span>
      <select name={name} defaultValue={value.slice(0, 7)}>
        {months.map((month) => <option key={month} value={month.slice(0, 7)}>{monthText(month)}</option>)}
      </select>
    </label>
  );

  return (
    <div className="commission-page">
      <div className="page-header with-action">
        <h1>Commission</h1>
        <div className="list-actions">
          <Link href="/commission/rates" className="button button-secondary">Insurers and rates</Link>
          <a href={`/api/commission/export?from=${from.slice(0, 7)}&until=${until.slice(0, 7)}`} className="button button-secondary" download>Export</a>
        </div>
      </div>

      {/* A plain form, so that the months are part of the address. */}
      <form key={`${from} ${until}`} action="/commission" className="one-line-form">
        {choice("from", "From", from)}
        {choice("until", "Until", until)}
        <button type="submit" className="button button-secondary">Show</button>
      </form>

      <Suspense key={`results ${from} ${until}`} fallback={<Loading />}>
        <CommissionResults from={from} until={until} months={months} />
      </Suspense>
    </div>
  );
}
