"use client";

import { useState } from "react";
import type { Field } from "@policydesk/shared/import-fields";
import type { PlannedRow, RowStatus } from "@policydesk/shared/import-plan";
import { TEXTS } from "@policydesk/shared/texts";
import type { ImportPreview } from "./import.server";

const PAGE_SIZE = 25;

const VIEWS: { status: RowStatus; label: string }[] = [
  { status: "problem", label: "With problems" },
  { status: "new", label: "New" },
  { status: "exists", label: "Already there" },
  { status: "left-out", label: "Left out" }
];

const labels = TEXTS.importFields;
const keyOf = ({ sheet, row }: PlannedRow) => `${sheet}:${row}`;

type ImportRowsProps = {
  preview: ImportPreview;
  leaveOut: string[];
  /** While the agent has to say whether Excel swapped its dates. */
  isInDoubt: boolean;
  disabled: boolean;
  onLeaveOut: (rows: string[]) => void;
};

/** Every row of the file as it was understood. Rows with problems come first, because nothing works before they are settled. */
export function ImportRows({ preview, isInDoubt, leaveOut, disabled, onLeaveOut }: ImportRowsProps) {
  const rowsOf = (status: RowStatus) => preview.rows.filter((row) => row.status === status);
  const views = VIEWS.map((view) => ({ ...view, rows: rowsOf(view.status) })).filter(({ rows }) => rows.length > 0);
  const [chosen, setChosen] = useState<RowStatus | null>(null);
  const [page, setPage] = useState(0);

  // The last row with a problem may just have been left out.
  const view = views.find(({ status }) => status === chosen) ?? views[0];
  if (!view) return null;

  const lastPage = Math.ceil(view.rows.length / PAGE_SIZE) - 1;
  const current = Math.min(page, lastPage);
  const hasSeveralSheets = preview.sheets.length > 1;

  return (
    <section className="import-rows" aria-label="Rows">
      <div className="view-tabs" role="group" aria-label="Which rows to show">
        {views.map(({ status, label, rows }) => (
          <button
            key={status}
            aria-pressed={status === view.status}
            className={status === "problem" ? "is-late" : undefined}
            onClick={() => {
              setChosen(status);
              setPage(0);
            }}
          >
            {label} {rows.length.toLocaleString("en-IN")}
          </button>
        ))}
      </div>

      {/* Leaving them all out now would lose rows that one answer puts right. */}
      {view.status === "problem" && isInDoubt && <p className="import-help">First say above whether Excel swapped day and month. That settles its dates in all rows.</p>}
      {view.status === "problem" && !isInDoubt && (
        <p className="import-help">
          Correct these rows in your file and choose it again, or leave them out.{" "}
          <button className="quiet-button" disabled={disabled} onClick={() => onLeaveOut([...leaveOut, ...view.rows.map(keyOf)])}>
            Leave out {view.rows.length === 1 ? "this row" : `all ${view.rows.length} rows`}
          </button>
        </p>
      )}

      <ul className="row-list">
        {view.rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((row) => (
          <li key={keyOf(row)}>
            <i>{hasSeveralSheets && `${preview.sheets[row.sheet].name}, `}row {row.row}</i>
            <div>
              <RowFacts row={row} />
              {row.problems.map(({ field, text }) => (
                <p key={`${field}${text}`} className="is-late">{field && !text.startsWith(labels[field]) && `${labels[field]}: `}{text}</p>
              ))}
              {row.status !== "left-out" && row.notes.map((note) => <p key={note}>{note}</p>)}
            </div>
            {row.status === "problem" && (
              <button className="quiet-button" disabled={disabled} onClick={() => onLeaveOut([...leaveOut, keyOf(row)])} aria-label={`Leave out row ${row.row}`}>
                Leave out
              </button>
            )}
            {row.status === "left-out" && (
              <button
                className="quiet-button"
                disabled={disabled}
                onClick={() => onLeaveOut(leaveOut.filter((key) => key !== keyOf(row)))}
                aria-label={`Take row ${row.row} back in`}
              >
                Take back in
              </button>
            )}
          </li>
        ))}
      </ul>

      {lastPage > 0 && (
        <div className="pagination">
          <button disabled={current === 0} onClick={() => setPage(current - 1)}>‹ Prev</button>
          <span>Page {current + 1} of {lastPage + 1}</span>
          <button disabled={current === lastPage} onClick={() => setPage(current + 1)}>Next ›</button>
        </div>
      )}
    </section>
  );
}

// Dates and statuses say nothing without their name.
const NAMED: Field[] = ["signedOn", "expiresOn", "dueDate", "paidOn", "amountPaid", "premium"];

function RowFacts({ row: { values } }: { row: PlannedRow }) {
  const { clientName, ...others } = values;
  const facts = (Object.entries(others) as [Field, string][]).map(([field, value]) =>
    NAMED.includes(field) ? `${labels[field].toLowerCase()} ${value}` : value
  );
  return (
    <>
      <b>{clientName ?? "No name"}</b>
      <span>{facts.join(", ")}</span>
    </>
  );
}
