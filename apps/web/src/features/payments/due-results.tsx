import Link from "next/link";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { type DueGroup, dueMessage, type DueRange, type DueRow, groupDue } from "@policydesk/shared/due-list";
import { formatRupees } from "@policydesk/shared/money";
import { fill, TEXTS } from "@policydesk/shared/texts";
import { Pager } from "@/components/pager";
import { OwnMessageButton } from "@/features/messages/own-message-button";
import { instalmentsReady } from "@/features/policies/instalments-ready.server";
import { pageOf } from "@/lib/list-page";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { DueActions, PrintAtOnce } from "./due-actions";
import { fetchDueList } from "./due-list";
import { namesInWords } from "./due-page";

type DueResultsProps = {
  range: DueRange;
  withOverdue: boolean;
  byPerson: boolean;
  page: number;
  /** Every row on one page, which is only for printing: with thousands of payments it is very large. */
  isWhole: boolean;
  hrefOf: (page: number) => string;
  wholeHref: string;
};

export async function DueResults({ range, withOverdue, byPerson, page: requested, isWhole, hrefOf, wholeHref }: DueResultsProps) {
  await instalmentsReady();
  const supabase = await createServerSupabaseClient();
  const rows = await fetchDueList(supabase, range, withOverdue);
  const today = dayInIndia();
  const days = { from: formatDate(range.from), until: formatDate(range.until) };

  if (rows.length === 0) return <div className="empty-state"><p>{fill(TEXTS.due.none, days)}</p></div>;

  const total = rows.reduce((paise, { owed }) => paise + Math.round(owed * 100), 0) / 100;
  const pageOfList = <Row,>(list: Row[]) => (isWhole ? { rows: list, page: 1, lastPage: 1 } : pageOf(list, requested));
  const people = byPerson ? pageOfList(groupDue(rows)) : null;
  const payments = pageOfList(rows);
  const { page, lastPage } = people ?? payments;

  return (
    <>
      <div className="list-toolbar due-summary">
        <div>
          <p><b>{formatRupees(total)}</b> in {rows.length === 1 ? "1 payment" : `${rows.length.toLocaleString("en-IN")} payments`}</p>
          <i>{fill(withOverdue ? TEXTS.due.titleOverdue : TEXTS.due.title, days)}</i>
          <i className="print-only">Printed on {formatDate(today)}</i>
          {lastPage > 1 && <i className="print-only">Only page {page} of {lastPage}. The button "Print" prints the whole list.</i>}
        </div>
        <DueActions range={range} withOverdue={withOverdue} printHref={lastPage > 1 ? wholeHref : undefined} />
      </div>
      {isWhole && <PrintAtOnce />}
      {isWhole && <Link className="back-link" href={hrefOf(1)}>← Back to the list in pages</Link>}
      {people ? <People groups={people.rows} /> : <Days rows={payments.rows} today={today} />}
      <Pager page={page} lastPage={lastPage} hrefOf={hrefOf} />
    </>
  );
}

function Days({ rows, today }: { rows: DueRow[]; today: string }) {
  return (
    <div className="table-wrap">
      <table className="rows">
        <thead>
          <tr>
            <th>Day</th>
            <th>Client</th>
            <th>Policy</th>
            <th>Vehicle</th>
            <th>Phone</th>
            <th className="amount">To pay</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isLate = row.due_date < today;
            return (
              <tr key={row.payment_id}>
                <td className="row-note">
                  <span className={isLate ? "is-late" : undefined}>{formatDate(row.due_date)}{isLate && <i> overdue</i>}</span>
                  <span className="is-narrow">, {row.insurance_type}</span>
                </td>
                <td className="row-name long-text"><Link href={`/clients/${row.client_id}`}>{row.client_name}</Link></td>
                <td className="is-wide long-text">{[row.insurance_type, row.policy_number].filter(Boolean).join(" ")}</td>
                <td className="is-wide">{row.vehicle_number || "—"}</td>
                <td className="is-wide">{row.client_phone}</td>
                <td className="row-amount amount">{formatRupees(row.owed)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function People({ groups }: { groups: DueGroup[] }) {
  return (
    <div className="table-wrap">
      <table className="rows">
        <thead>
          <tr>
            <th>Who</th>
            <th>Payments</th>
            <th className="amount">To pay</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => {
            // The contact alone needs no word about whose payments these are.
            const namesOthers = group.rows.some((row) => row.client_id !== group.clientId);
            const names = namesInWords(group.rows.map((row) => row.client_name));
            return (
              <tr key={group.id}>
                <td className="row-name long-text">
                  <Link href={`/clients/${group.clientId}`}>{group.name}</Link>
                  {namesOthers && <i>for the family {group.familyName}: {names}</i>}
                </td>
                <td className="row-note">
                  {group.rows.length === 1 ? "1 payment" : `${group.rows.length} payments`}, <i>from {formatDate(group.rows[0].due_date)}</i>
                </td>
                <td className="row-amount amount">{formatRupees(group.total)}</td>
                <td className="actions">
                  <OwnMessageButton
                    client={{ id: group.clientId, name: group.name, phone: group.phone }}
                    payments={group.rows.map((row) => ({ id: row.payment_id, label: row.insurance_type, owed: row.owed, due_date: row.due_date }))}
                    text={dueMessage(group)}
                    note={namesOthers ? `Goes to ${group.name} and names payments of ${names}.` : undefined}
                    isShort
                  />
                </td>
              </tr>
            );
            })}
          </tbody>
        </table>
      </div>
  );
}
