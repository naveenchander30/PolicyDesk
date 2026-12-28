import { type Cell, LONGEST_CELL } from "@policydesk/shared/import-values";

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
/** Letters in all cells together. Excel stores a text once however many cells show it, so a tiny file can hold billions. */
const MOST_TEXT = 10_000_000;
/** One file must not keep the server from answering everybody else. */
const LONGEST_WORK_MS = 5000;

export const TOO_MANY_ROWS = `This file has more than ${MOST_ROWS.toLocaleString("en-IN")} rows. Split it into smaller files.`;
export const OLD_OR_LOCKED =
  "This file is protected by a password, or it is an old .xls file. Open it, remove the password, and save it as .xlsx or CSV.";
export const NOT_A_TABLE = "This is not an Excel (.xlsx) or CSV file.";
export const TOO_SLOW = "Reading this file takes too long. Copy only the rows and columns you need into a new file.";
export const DAMAGED = "This file is damaged or not a normal Excel file. Open it in Excel and save it again as .xlsx.";
export const TOO_LARGE_INSIDE = "This Excel file is too large when unpacked. Copy only the rows you need into a new file.";

/** Checks each cell of a file before anything else looks at its text. */
export function cellLimit() {
  let left = MOST_TEXT;
  return (length: number, row: number) => {
    if (length > LONGEST_CELL) {
      throw new UnreadableFile(`A cell in row ${row} has more than ${LONGEST_CELL.toLocaleString("en-IN")} letters. Shorten it, or remove its column.`);
    }
    left -= length;
    if (left < 0) throw new UnreadableFile(TOO_LARGE_INSIDE);
  };
}

/**
 * Counts the time that several pieces of work take together, without the waiting in between. Each piece gets a
 * check that it calls again and again, and that stops it when the time is used up.
 */
export function timeLimit(longest = LONGEST_WORK_MS) {
  let left = longest;
  return <Result>(work: (check: () => void) => Result): Result => {
    const start = performance.now();
    try {
      return work(() => {
        if (performance.now() - start > left) throw new UnreadableFile(TOO_SLOW);
      });
    } finally {
      left -= performance.now() - start;
    }
  };
}
