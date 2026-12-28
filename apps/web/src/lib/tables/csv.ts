import type { Cell } from "@policydesk/shared/import-values";
import { cellLimit, MOST_COLUMNS, MOST_ROWS, NOT_A_TABLE, type Table, TOO_MANY_ROWS, UnreadableFile, type WrittenCell, type WrittenTable } from "./table";

/** Excel writes CSV files in several encodings, depending on the menu entry and the country. */
function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** The separator that the first line with one uses most, outside of quotes. */
function separatorOf(text: string): string {
  const counts = new Map([[",", 0], [";", 0], ["\t", 0]]);
  let isQuoted = false;
  for (let i = 0; i < Math.min(text.length, 20_000); i++) {
    const letter = text[i];
    if (letter === '"') isQuoted = !isQuoted;
    else if (isQuoted) continue;
    else if (letter === "\n" && [...counts.values()].some((count) => count > 0)) break;
    else if (counts.has(letter)) counts.set(letter, counts.get(letter)! + 1);
  }
  return [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0];
}

export function readCsv(bytes: Uint8Array): Table {
  const text = decode(bytes);
  if (text.includes("\0")) throw new UnreadableFile(NOT_A_TABLE);

  const separator = separatorOf(text);
  const rows: Table["rows"] = [];
  let cells: Cell[] = [];
  let cell = "";
  let isBlank = true;
  let isQuoted = false;
  let quoteStart = 0;
  let line = 1;
  let rowLine = 1;

  const checkCell = cellLimit();

  const endCell = () => {
    checkCell(cell.length, rowLine);
    if (cells.length < MOST_COLUMNS) cells.push(cell.trim() === "" ? null : cell);
    cell = "";
    isBlank = true;
  };
  const endRow = () => {
    endCell();
    if (cells.some((value) => value !== null)) {
      if (rows.length > MOST_ROWS) throw new UnreadableFile(TOO_MANY_ROWS);
      rows.push({ number: rowLine, cells });
    }
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const letter = text[i];
    if (letter === "\n") line++;
    if (isQuoted) {
      if (letter !== '"') cell += letter;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else isQuoted = false;
    } else if (letter === '"' && isBlank) {
      isQuoted = true;
      quoteStart = line;
      isBlank = false;
      cell = "";
    } else if (letter === separator) {
      endCell();
    } else if (letter === "\n" || letter === "\r") {
      if (letter === "\r" && text[i + 1] === "\n") {
        i++;
        line++;
      }
      endRow();
      if (letter === "\r" && text[i] !== "\n") line++;
      rowLine = line;
    } else {
      cell += letter;
      if (letter !== " ") isBlank = false;
    }
  }
  if (isQuoted) {
    throw new UnreadableFile(`A quotation mark that opens in line ${quoteStart} is never closed, so the rows after it cannot be told apart.`);
  }
  endRow();
  return { name: "CSV", rows };
}

/**
 * Makes sure that a spreadsheet program shows a text and never runs it. Excel and
 * others take anything that starts like this for a formula, and a client's name can come from a
 * stranger. Importing takes the apostrophe off again.
 */
const harmless = (text: string) => (/^[\s']*[=+\-@＝＋－＠]|^[\t\r\n]/.test(text) ? `'${text}` : text);

function writeCell(cell: WrittenCell): string {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);
  // Day first, as in India, in the form that both people and the import read.
  if (typeof cell === "object") return cell.day.split("-").reverse().join("/");
  const text = harmless(cell);
  return /[",;\t\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The mark at the start tells Excel that the text is UTF-8. */
export function writeCsv({ headings, rows }: WrittenTable): Uint8Array<ArrayBuffer> {
  const lines = [headings, ...rows].map((cells) => cells.map(writeCell).join(","));
  return new TextEncoder().encode(`\ufeff${lines.join("\r\n")}\r\n`);
}
