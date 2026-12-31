"use client";

import { useState } from "react";
import { formatDate, isDay } from "@policydesk/shared/dates";
import { type Field as ImportField, FIELDS, type ImportKind } from "@policydesk/shared/import-fields";
import { TEXTS } from "@policydesk/shared/texts";
import { Field } from "@/components/field";
import { ExcelDates } from "./excel-dates";
import { columnName, type ExcelDoubt, KIND_NAMES, listInWords } from "./import-words";
import type { PreviewSheet, SheetChoice } from "./import.server";

const labels = TEXTS.importFields;
// Only of use for a file that PolicyDesk has written itself, where they are found by their headings.
const OWN_IDS: ImportField[] = ["clientId", "policyId", "paymentId"];

type ImportSheetProps = {
  sheet: PreviewSheet;
  /** Fields that several columns fit, and that are not answered yet. */
  open: ImportField[];
  hasSeveralSheets: boolean;
  /** Set while the agent has to say whether Excel's dates are right. */
  doubt: ExcelDoubt | undefined;
  disabled: boolean;
  onChange: (change: Pick<SheetChoice, "kind" | "headingRow" | "monthFirst" | "excelDates">) => void;
  onColumn: (field: ImportField, column: number | null) => void;
};

/** How one sheet of the file was understood, with everything the agent can set right. */
export function ImportSheet({ sheet, open, hasSeveralSheets, doubt, disabled, onChange, onColumn }: ImportSheetProps) {
  const { kind, columns, missing, guessed } = sheet;
  const fields = kind === null || kind === "skip" ? [] : FIELDS[kind].filter((field) => !OWN_IDS.includes(field) || columns[field] !== undefined);
  const matched = fields.filter((field) => columns[field] !== undefined);
  const questions = [...new Set([...missing, ...open])];
  const needsAnswer = questions.length > 0;
  // Stays open after the last answer, so that it can be checked. The same goes for columns that were worked out.
  const [isOpen, setIsOpen] = useState(needsAnswer || guessed.length > 0);
  if (needsAnswer && !isOpen) setIsOpen(true);

  return (
    <section className="import-sheet" aria-label={hasSeveralSheets ? `Sheet ${sheet.name}` : "Columns"}>
      <Field label={hasSeveralSheets ? `The sheet "${sheet.name}" has` : "This file has"} error={kind === null ? "Choose what this is." : null}>
        {(ids) => (
          <select {...ids} value={kind ?? ""} disabled={disabled} onChange={(event) => onChange({ kind: event.target.value as ImportKind | "skip" })}>
            {kind === null && <option value="">Choose...</option>}
            {(Object.keys(KIND_NAMES) as ImportKind[]).map((name) => (
              <option key={name} value={name}>{name === "policies" ? "Policies, with their clients" : KIND_NAMES[name]}</option>
            ))}
            <option value="skip">Something else. Leave it out</option>
          </select>
        )}
      </Field>

      {sheet.readLike && (
        <p>
          Read like <b>{sheet.readLike}</b>, which had the same headings{sheet.monthFirst && ". Its dates had the month first"}. You can change that here.
        </p>
      )}

      {(doubt || sheet.excelDates) && <ExcelDates sheet={sheet} doubt={doubt} disabled={disabled} onChange={onChange} />}

      {fields.length > 0 && (
        <details className="fold" open={isOpen} onToggle={(event) => setIsOpen(event.currentTarget.open)}>
          <summary>
            {needsAnswer
              ? `Which column is ${listInWords(questions.map((field) => labels[field].toLowerCase()))}?`
              : `${matched.length} columns recognised`}
          </summary>
          {guessed.length > 0 && (
            <p>
              PolicyDesk worked these out. Please check them: <b>{listInWords(guessed.map((field) => `${labels[field]} (${columnName(sheet, columns[field]!)})`))}</b>.
            </p>
          )}
          {/* Also while something else is missing: a due date that is left out would mean no payments later. */}
          {sheet.ignored.length > 0 && (
            <p>Not imported: <b>{listInWords(sheet.ignored)}</b>. If you need one of them, choose it below.</p>
          )}

          <div className="column-list">
            {fields.map((field) => (
              <Field
                key={field}
                label={labels[field]}
                error={
                  open.includes(field)
                    ? "Several columns fit. Choose one."
                    : missing.includes(field) ? "This is needed. Choose its column." : null
                }
                hint={exampleOf(sheet, columns[field])}
              >
                {(ids) => (
                  <select
                    {...ids}
                    value={open.includes(field) ? "open" : (columns[field] ?? "")}
                    disabled={disabled}
                    onChange={(event) => onColumn(field, event.target.value === "" ? null : Number(event.target.value))}
                  >
                    {open.includes(field) && <option value="open">Choose...</option>}
                    <option value="">Not in this file</option>
                    {sheet.headings.map((_, column) => (
                      <option key={column} value={column}>
                        {columnName(sheet, column)}
                        {sheet.examples[column] && ` (${readable(sheet.examples[column])})`}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ))}
          </div>

          <fieldset className="choices" disabled={disabled}>
            <legend>Dates in this {hasSeveralSheets ? "sheet" : "file"} are written</legend>
            <label>
              <input type="radio" name={`order-${sheet.name}`} checked={!sheet.monthFirst} onChange={() => onChange({ monthFirst: false })} /> Day first: 25/12/2026
            </label>
            <label>
              <input type="radio" name={`order-${sheet.name}`} checked={sheet.monthFirst} onChange={() => onChange({ monthFirst: true })} /> Month first: 12/25/2026
            </label>
          </fieldset>

          <HeadingRow key={sheet.headingRow} sheet={sheet} disabled={disabled} onChange={(headingRow) => onChange({ headingRow })} />
        </details>
      )}
    </section>
  );
}

/** Excel keeps dates as numbers, so only those that were typed look like the file. */
const readable = (example: string) => (isDay(example) ? formatDate(example) : example);

const exampleOf = (sheet: PreviewSheet, column: number | undefined) =>
  column !== undefined && sheet.examples[column] ? `For example: ${readable(sheet.examples[column])}` : undefined;

function HeadingRow({ sheet, disabled, onChange }: { sheet: PreviewSheet; disabled: boolean; onChange: (row: number) => void }) {
  return (
    <Field label="The headings are in row" hint="The row number at the left edge in Excel. Everything above it is left out.">
      {(ids) => (
        <input
          {...ids}
          className="short-input"
          type="number"
          min={1}
          defaultValue={sheet.headingRow}
          disabled={disabled}
          // Not while typing, because every change reads the whole file again.
          onBlur={(event) => {
            const row = Number(event.target.value);
            if (Number.isInteger(row) && row > 0 && row !== sheet.headingRow) onChange(row);
          }}
        />
      )}
    </Field>
  );
}
