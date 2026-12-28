"use client";

import type { ExcelDoubt } from "./import-words";
import type { PreviewSheet, SheetChoice } from "./import.server";

type ExcelDatesProps = {
  sheet: PreviewSheet;
  /** A row to decide it by, until the agent has answered. */
  doubt: ExcelDoubt | undefined;
  disabled: boolean;
  onChange: (change: Pick<SheetChoice, "excelDates">) => void;
};

/**
 * Excel turns only those typed dates into real ones that fit the order it expects, and swaps day and month in them when
 * that is the wrong order. Nobody but the agent can tell, best by a client they know.
 */
export function ExcelDates({ sheet, doubt, disabled, onChange }: ExcelDatesProps) {
  const id = `excel-${sheet.name}`;
  const choice = (value: "right" | "swapped", text: string) => (
    <label>
      <input type="radio" name={id} checked={sheet.excelDates === value} onChange={() => onChange({ excelDates: value })} /> {text}
    </label>
  );

  return (
    <fieldset className="choices excel-dates" disabled={disabled} aria-describedby={`${id}-help`}>
      <legend>Did Excel swap day and month?</legend>
      <p id={`${id}-help`}>
        Excel understood only some dates here, and may have swapped day and month in them.
        {doubt && <> For {doubt.who} it says <b>{doubt.shown}</b>. Is that right, or should it be <b>{doubt.swapped}</b>?</>}
      </p>
      {choice("right", doubt ? `${doubt.shown} is right` : "No, its dates are right")}
      {choice("swapped", doubt ? `It should be ${doubt.swapped}` : "Yes, swap them back")}
    </fieldset>
  );
}
