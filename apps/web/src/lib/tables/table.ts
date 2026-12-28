import type { Cell } from "@policydesk/shared/import-values";

/** A row that has something in it. `number` is what the agent sees at its left edge. */
export type TableRow = { number: number; cells: Cell[] };
export type Table = { name: string; rows: TableRow[] };

/** A cell to write: text, an amount in rupees, a day, or nothing. */
export type WrittenCell = string | number | { day: string } | null;
export type WrittenTable = { name: string; headings: string[]; rows: WrittenCell[][] };

/** A file that cannot be read. The message is for the agent. */
export class UnreadableFile extends Error {}

export const LARGEST_IMPORT = 4 * 1024 * 1024;
export const MOST_ROWS = 10_000;
export const MOST_COLUMNS = 100;

export const TOO_MANY_ROWS = `This file has more than ${MOST_ROWS.toLocaleString("en-IN")} rows. Split it into smaller files.`;
export const OLD_OR_LOCKED =
  "This file is protected by a password, or it is an old .xls file. Open it, remove the password, and save it as .xlsx or CSV.";
export const NOT_A_TABLE = "This is not an Excel (.xlsx) or CSV file.";
export const DAMAGED = "This file is damaged or not a normal Excel file. Open it in Excel and save it again as .xlsx.";
export const TOO_LARGE_INSIDE = "This Excel file is too large when unpacked. Copy only the rows you need into a new file.";
