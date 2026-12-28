"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatDay } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { dueInWords, rosetteInWords } from "@policydesk/shared/rosette";
import { Rosette } from "@/components/rosette";
import { MarkPaidButton } from "@/features/payments/mark-paid-button";
import type { TodayGroup, TodayRow } from "./today-queries.server";

const TITLES: Record<TodayGroup["key"], string> = { late: "Late", week: "This week", later: "Later" };

type TodayBoardProps = {
  groups: TodayGroup[];
  today: string;
  /** Shown below the list. */
  children: ReactNode;
};

/** The payments to look after, and next to them the policy of the one that is chosen. */
export function TodayBoard({ groups, today, children }: TodayBoardProps) {
  const rows = groups.flatMap((group) => group.rows);
  const [chosen, setChosen] = useState<{ row: TodayRow; status: "open" | "paid" | "undone" } | null>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);

  // A payment leaves the list when it is paid, but stays in the panel, where its ring closes.
  const listed = rows.find((row) => row.payment.id === chosen?.row.payment.id);
  const row = listed ?? (chosen && chosen.status !== "open" ? chosen.row : rows[0]);
  const isPaid = chosen?.status === "paid" && chosen.row.payment.id === row?.payment.id;

  // The button that had the focus is gone together with its row. Without this, the keyboard would start again at the
  // top of the page. It does not move to the next button, where a second press would mark the wrong payment as paid.
  useEffect(() => {
    if (chosen?.status !== "paid" || listed || document.activeElement !== document.body) return;
    const isPanelVisible = panelHeading.current?.offsetParent != null;
    (isPanelVisible ? panelHeading : listHeading).current?.focus({ preventScroll: true });
  }, [chosen, listed]);

  const choose = (choice: TodayRow) => setChosen({ row: choice, status: "open" });
  const follow = (choice: TodayRow) => ({
    onPaid: () => setChosen({ row: choice, status: "paid" }),
    onUndone: () => setChosen({ row: choice, status: "undone" })
  });

  return (
    <div className={row ? "today-body has-panel" : "today-body"}>
      <div className="today-list">
        {rows.length === 0 && (
          <div className="empty-state">
            <h2 ref={listHeading} tabIndex={-1}>Nothing to collect</h2>
            <p>No payment is due in the next 30 days. Payments are added from a policy&apos;s page.</p>
            <Link href="/policies" className="button">View Policies</Link>
          </div>
        )}

        {groups.map((group, i) => (
          <section key={group.key} aria-labelledby={`today-${group.key}`}>
            <div className="group-heading">
              <h2 id={`today-${group.key}`} ref={i === 0 ? listHeading : undefined} tabIndex={-1}>
                {TITLES[group.key]}
              </h2>
              <i>{formatRupees(group.owed)}</i>
            </div>
            <ul className="due-list">
              {group.rows.map((item) => (
                <DueRow
                  key={item.payment.id}
                  row={item}
                  today={today}
                  isLate={group.key === "late"}
                  isChosen={item === row}
                  onChoose={() => choose(item)}
                  {...follow(item)}
                />
              ))}
            </ul>
            {group.count > group.rows.length && (
              <p className="more-rows">
                The first {group.rows.length} of {group.count.toLocaleString("en-IN")}.{" "}
                {group.key === "late" ? (
                  <Link href="/payments?view=overdue">All late payments</Link>
                ) : (
                  <Link href="/payments">All unpaid payments</Link>
                )}
              </p>
            )}
          </section>
        ))}

        {children}
      </div>

      {row && (
        <aside className="policy-panel" aria-labelledby="chosen-client">
          <div>
            <h2 id="chosen-client" ref={panelHeading} tabIndex={-1}>{row.client.name}</h2>
            <i>{[row.typeName, row.policyNumber].filter(Boolean).join(", ")}</i>
            <Rosette
              key={row.payment.id}
              facts={isPaid ? row.factsOncePaid : row.facts}
              typeName={row.typeName}
              size={270}
              draws={chosen !== null}
            />
            <Explanation row={row} isPaid={isPaid} today={today} />
            <div className="panel-actions">
              {!isPaid && (
                <MarkPaidButton
                  key={row.payment.id}
                  payment={row.payment}
                  clientName={row.client.name}
                  {...follow(row)}
                />
              )}
              <Link href={`/clients/${row.client.id}`} className="button button-secondary">Open client</Link>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}

function Explanation({ row, isPaid, today }: { row: TodayRow; isPaid: boolean; today: string }) {
  const { payment, facts, factsOncePaid } = row;
  const words = isPaid
    ? rosetteInWords(factsOncePaid, { ...payment, status: "paid", amount_paid: payment.amount_due }, today)
    : rosetteInWords(facts, payment, today);

  return (
    <p className="rosette-words">
      <b>{words.years}</b> {words.ring}
    </p>
  );
}

type DueRowProps = {
  row: TodayRow;
  today: string;
  isLate: boolean;
  isChosen: boolean;
  onChoose: () => void;
  onPaid: () => void;
  onUndone: () => void;
};

function DueRow({ row, today, isLate, isChosen, onChoose, onPaid, onUndone }: DueRowProps) {
  const { payment, client, typeName, policyNumber, facts, owed } = row;
  const nameId = `due-${payment.id}`;
  const when = isLate
    ? dueInWords(payment.due_date, today)
    : payment.due_date === today ? "today" : formatDay(payment.due_date!);

  const name = (
    <>
      {client.name}
      <i>
        {typeName}
        {policyNumber && <span className="is-wide">, {policyNumber}</span>}
        <span className="is-narrow">, {when}</span>
      </i>
    </>
  );

  return (
    <li className={isLate ? "due-row is-late" : "due-row"} data-chosen={isChosen || undefined}>
      <Rosette facts={facts} typeName={typeName} size={54} />
      {/* With the panel next to the list the name chooses what it shows. Without it, the name leads to the client. */}
      <button className="due-name with-panel" id={nameId} aria-pressed={isChosen} onClick={onChoose}>{name}</button>
      <Link className="due-name without-panel" href={`/clients/${client.id}`}>{name}</Link>
      <i className="due-when">{when}</i>
      <span className="due-amount">{payment.amount_due ? formatRupees(owed) : "No amount"}</span>
      <MarkPaidButton
        payment={payment}
        clientName={client.name}
        isQuiet={!isLate}
        describedBy={nameId}
        // The panel turns to this policy at once, so that its ring can be seen closing.
        onStart={onChoose}
        onPaid={onPaid}
        onUndone={onUndone}
      />
    </li>
  );
}
