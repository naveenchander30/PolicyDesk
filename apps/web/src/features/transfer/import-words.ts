import { formatDate } from "@policydesk/shared/dates";
import type { ImportKind } from "@policydesk/shared/import-fields";
import type { PlannedRow } from "@policydesk/shared/import-plan";
import { TEXTS } from "@policydesk/shared/texts";
import type { ImportPreview, ImportResult, PreviewSheet, WorkSince } from "./import.server";

const NOUNS: Record<keyof ImportResult, [one: string, many: string]> = {
  clients: ["client", "clients"],
  policies: ["policy", "policies"],
  payments: ["payment", "payments"],
  insurance_types: ["insurance type", "insurance types"],
  insurers: ["insurer", "insurers"]
};

export const KIND_NAMES: Record<ImportKind, string> = { clients: "Clients", policies: "Policies", payments: "Payments" };

export const count = (number: number, [one, many]: [one: string, many: string]) =>
  `${number.toLocaleString("en-IN")} ${number === 1 ? one : many}`;

/** "1 client, 2 policies and 3 payments". */
export function listInWords(parts: string[]): string {
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** "120 clients, 140 policies and 2 insurance types", without what is zero. */
export function addedInWords(added: ImportResult): string {
  const kinds = Object.keys(NOUNS) as (keyof ImportResult)[];
  return listInWords(kinds.filter((kind) => added[kind] > 0).map((kind) => count(added[kind], NOUNS[kind])));
}

export const resultOf = ({ adds }: Pick<ImportPreview, "adds">): ImportResult => ({
  ...adds,
  insurance_types: adds.insurance_types.length,
  insurers: adds.insurers.length
});

const WORK: Record<keyof WorkSince, [one: string, many: string]> = {
  changed_clients: ["client was changed", "clients were changed"],
  changed_policies: ["policy was changed", "policies were changed"],
  changed_payments: ["payment was changed", "payments were changed"],
  added_policies: ["policy was added", "policies were added"],
  added_payments: ["payment was added", "payments were added"],
  reminders: ["reminder was sent", "reminders were sent"],
  permissions: ["answer about messages was noted", "answers about messages were noted"],
  commission_rates: ["commission rate was entered", "commission rates were entered"]
};

/** What was done since an import, and would be lost with it. */
export const workInWords = (work: WorkSince): string[] =>
  (Object.keys(WORK) as (keyof WorkSince)[]).filter((kind) => work[kind] > 0).map((kind) => count(work[kind], WORK[kind]));

const [BEFORE_DAY, AFTER_DAY] = TEXTS.import.dateMaybeSwapped.split("{day}");

/** A date that Excel may have swapped, as it is and as it would be: "7 Aug 2027" and "8 Jul 2027". */
export type ExcelDoubt = { who: string; shown: string; swapped: string };

/** What the agent has to decide about Excel's dates before this row can be read. */
export function excelDoubtOf({ row, values, problems }: Pick<PlannedRow, "row" | "values" | "problems">): ExcelDoubt | undefined {
  const text = problems.map((problem) => problem.text).find((text) => text.startsWith(BEFORE_DAY) && text.endsWith(AFTER_DAY));
  if (!text) return undefined;
  const shown = text.slice(BEFORE_DAY.length, -AFTER_DAY.length);
  const [year, month, day] = new Date(`${shown} UTC`).toISOString().slice(0, 10).split("-");
  return { who: values.clientName ?? `row ${row}`, shown, swapped: formatDate(`${year}-${day}-${month}`) };
}

/** A column as the agent sees it in the file. One without a heading goes by its letter in Excel. */
export function columnName(sheet: Pick<PreviewSheet, "headings">, column: number): string {
  if (sheet.headings[column]) return sheet.headings[column];
  const letters = (n: number): string => (n < 26 ? "" : letters(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
  return `Column ${letters(column)}`;
}
