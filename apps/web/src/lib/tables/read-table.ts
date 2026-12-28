import { readCsv } from "./csv";
import { NOT_A_TABLE, OLD_OR_LOCKED, type Table, UnreadableFile } from "./table";
import { readXlsx } from "./xlsx";

/** Reads a CSV or Excel file. What it is follows from its content, not from its name. */
export function readTables(bytes: Uint8Array, check: () => void = () => {}): Table[] {
  const starts = (...start: number[]) => start.every((byte, i) => bytes[i] === byte);
  if (starts(0x50, 0x4b)) return readXlsx(bytes, check);
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new UnreadableFile(OLD_OR_LOCKED);
  // A PDF, a picture, or a web page that only calls itself .xls.
  if (starts(0x25, 0x50, 0x44, 0x46) || starts(0x89, 0x50) || starts(0xff, 0xd8)) throw new UnreadableFile(NOT_A_TABLE);
  if (/^\s*<(!doctype|html|\?xml|table)/i.test(Buffer.from(bytes.subarray(0, 200)).toString("latin1"))) {
    throw new UnreadableFile("This file is a web page, although it may be called .xls. Open it in Excel and save it as .xlsx.");
  }
  return [readCsv(bytes)].filter(({ rows }) => rows.length > 0);
}
