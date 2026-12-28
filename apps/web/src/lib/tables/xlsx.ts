import { addDays } from "@policydesk/shared/dates";
import type { Cell } from "@policydesk/shared/import-values";
import { cellLimit, DAMAGED, MOST_COLUMNS, MOST_ROWS, NOT_A_TABLE, type Table, TOO_MANY_ROWS, UnreadableFile, type WrittenCell, type WrittenTable } from "./table";
import { openZip, writeZip } from "./zip";

const LONGEST_TAG = 10_000;
const MOST_SHEETS = 20;

type Tag = { name: string; attributes: string; isEnd: boolean; isEmpty: boolean };

/**
 * Walks through XML once, from start to end. It knows only what Excel files
 * need. A document type, which is where XML gets dangerous, is refused.
 */
function walk(xml: string, check: () => void, onTag: (tag: Tag) => void, onText: (text: string) => void = () => {}) {
  let at = 0;
  for (let steps = 0; at < xml.length; steps++) {
    if (steps % 1000 === 0) check();
    const start = xml.indexOf("<", at);
    if (start < 0) break;
    if (start > at) onText(unescape(xml.slice(at, start)));

    if (xml.startsWith("<!--", start)) at = after(xml, "-->", start);
    else if (xml.startsWith("<?", start)) at = after(xml, "?>", start);
    else if (xml.startsWith("<![CDATA[", start)) {
      at = after(xml, "]]>", start);
      onText(xml.slice(start + 9, at - 3));
    } else if (xml[start + 1] === "!") throw new UnreadableFile(DAMAGED);
    else {
      let quote = "";
      let end = start + 1;
      for (; end < xml.length && (quote || xml[end] !== ">"); end++) {
        if (quote ? xml[end] === quote : xml[end] === '"' || xml[end] === "'") quote = quote ? "" : xml[end];
        if (end - start > LONGEST_TAG) throw new UnreadableFile(DAMAGED);
      }
      if (end >= xml.length) throw new UnreadableFile(DAMAGED);
      const isEnd = xml[start + 1] === "/";
      const isEmpty = xml[end - 1] === "/";
      const inside = xml.slice(start + (isEnd ? 2 : 1), isEmpty ? end - 1 : end);
      const space = inside.search(/\s/);
      const fullName = space < 0 ? inside : inside.slice(0, space);
      onTag({
        name: fullName.slice(fullName.indexOf(":") + 1),
        attributes: space < 0 ? "" : inside.slice(space),
        isEnd,
        isEmpty
      });
      at = end + 1;
    }
  }
}

function after(xml: string, mark: string, from: number): number {
  const at = xml.indexOf(mark, from);
  if (at < 0) throw new UnreadableFile(DAMAGED);
  return at + mark.length;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function unescape(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (whole, hex, decimal, named) => {
    if (named) return NAMED[named.toLowerCase()];
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const patterns = new Map<string, RegExp>();

function attribute({ attributes }: Tag, name: string): string | null {
  let pattern = patterns.get(name);
  if (!pattern) {
    pattern = new RegExp(`\\s(?:\\w{1,20}:)?${name}\\s?=\\s?(?:"([^"]*)"|'([^']*)')`);
    patterns.set(name, pattern);
  }
  const found = pattern.exec(attributes);
  return found ? unescape(found[1] ?? found[2]) : null;
}

/** Whether a number format shows a day. Text in quotes, colours and escaped letters do not count. */
const showsDay = (format: string) => /[dy]/i.test(format.replace(/"[^"]*"|\[[^[\]]*\]|\\./g, "").replace(/general/i, ""));

function readDateStyles(xml: string, check: () => void): boolean[] {
  const own = new Map<number, string>();
  const styles: boolean[] = [];
  let isInside = false;
  walk(xml, check, (tag) => {
    if (tag.name === "numFmt" && !tag.isEnd) own.set(Number(attribute(tag, "numFmtId")), attribute(tag, "formatCode") ?? "");
    if (tag.name === "cellXfs") isInside = !tag.isEnd && !tag.isEmpty;
    if (tag.name === "xf" && !tag.isEnd && isInside) {
      const id = Number(attribute(tag, "numFmtId"));
      // Excel's own date formats, also those of other languages.
      const isBuiltIn = (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58);
      styles.push(own.has(id) ? showsDay(own.get(id)!) : isBuiltIn);
    }
  });
  return styles;
}

function readSharedTexts(xml: string, check: () => void): string[] {
  const texts: string[] = [];
  let isText = false;
  let isPronunciation = false;
  walk(
    xml,
    check,
    (tag) => {
      if (tag.name === "si" && !tag.isEnd) texts.push("");
      if (tag.name === "rPh") isPronunciation = !tag.isEnd && !tag.isEmpty;
      if (tag.name === "t") isText = !tag.isEnd && !tag.isEmpty;
    },
    (text) => {
      if (isText && !isPronunciation) texts[texts.length - 1] += text;
    }
  );
  return texts;
}

/** Excel counts days, and thinks that 1900 was a leap year. Numbers before March 1900 are not used as dates here. */
function dayOf(serial: number, starts1904: boolean): string | null {
  const days = Math.floor(serial) + (starts1904 ? 1462 : 0);
  return days >= 61 && days < 2_958_466 ? addDays("1899-12-30", days) : null;
}

/** "AB12" is column 27. */
function columnOf(reference: string): number {
  let column = 0;
  for (const letter of reference.match(/^[A-Z]{1,3}/)?.[0] ?? "") column = column * 26 + letter.charCodeAt(0) - 64;
  return column - 1;
}

type Book = { texts: string[]; isDate: boolean[]; starts1904: boolean; checkCell: ReturnType<typeof cellLimit> };

function readSheet(xml: string, { texts, isDate, starts1904, checkCell }: Book, check: () => void): Table["rows"] {
  const rows: Table["rows"] = [];
  let row: Table["rows"][number] | null = null;
  let number = 0;
  let column = -1;
  let type = "";
  let style = 0;
  let value = "";
  let isValue = false;
  let hasValue = false;
  let isFormula = false;

  function endCell() {
    if (!row || column < 0 || column >= MOST_COLUMNS) return;
    checkCell(value.length, number);
    if (type === "s") checkCell(texts[Number(value)]?.length ?? 0, number);
    let cell: Cell;
    // An empty text is a result as well, of =IF(A2="", "", A2) for example. "#N/A" is how people write that there is nothing.
    if (isFormula && (type === "str" ? !hasValue : value.trim() === "" || (type === "e" && value !== "#N/A"))) cell = { noResult: true };
    else if (value.trim() === "") return;
    else if (type === "s") cell = texts[Number(value)] ?? null;
    else if (type === "b") cell = value === "1" ? "Yes" : "No";
    else if (type === "d") cell = { day: value.slice(0, 10) };
    else if (type === "str" || type === "inlineStr" || type === "e") cell = value;
    else {
      const amount = Number(value);
      const day = isDate[style] ? dayOf(amount, starts1904) : null;
      cell = day ? { day } : Number.isFinite(amount) ? amount : value;
    }
    if (typeof cell === "string" && cell.trim() === "") return;
    while (row.cells.length < column) row.cells.push(null);
    row.cells[column] = cell;
  }

  walk(
    xml,
    check,
    (tag) => {
      if (tag.name === "row") {
        if (!tag.isEnd) {
          number = Number(attribute(tag, "r")) || number + 1;
          row = { number, cells: [] };
          column = -1;
        }
        if ((tag.isEnd || tag.isEmpty) && row?.cells.some((cell) => cell !== null)) {
          if (rows.length > MOST_ROWS) throw new UnreadableFile(TOO_MANY_ROWS);
          rows.push(row);
          row = null;
        }
      } else if (tag.name === "c") {
        if (!tag.isEnd) {
          const reference = attribute(tag, "r");
          column = reference ? columnOf(reference) : column + 1;
          type = attribute(tag, "t") ?? "n";
          style = Number(attribute(tag, "s") ?? 0);
          value = "";
          hasValue = false;
          isFormula = false;
        }
        if (tag.isEnd) endCell();
      } else if (tag.name === "f") {
        isFormula = true;
      } else if (tag.name === "v" || tag.name === "t") {
        hasValue = true;
        // A formula stands in <f>, and its last result in <v>. Only the result is read.
        isValue = !tag.isEnd && !tag.isEmpty;
      }
    },
    (text) => {
      if (isValue) value += text;
    }
  );
  return rows;
}

const DOCUMENT_LINK = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** Reads the visible sheets of an Excel file. Formulas are never worked out. */
export function readXlsx(bytes: Uint8Array, check: () => void): Table[] {
  const open = openZip(bytes);
  const book = open("xl/workbook.xml");
  const links = open("xl/_rels/workbook.xml.rels");
  if (!book || !links) throw new UnreadableFile(NOT_A_TABLE);

  const targets = new Map<string, string>();
  walk(links, check, (tag) => {
    const target = attribute(tag, "Target");
    if (tag.name === "Relationship" && target) {
      targets.set(attribute(tag, "Id") ?? "", target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    }
  });

  const sheets: { name: string; path: string }[] = [];
  let starts1904 = false;
  walk(book, check, (tag) => {
    if (tag.name === "workbookPr") starts1904 = ["1", "true"].includes(attribute(tag, "date1904") ?? "");
    if (tag.name === "sheet" && (attribute(tag, "state") ?? "visible") === "visible") {
      const path = targets.get(attribute(tag, "id") ?? "");
      if (path) sheets.push({ name: attribute(tag, "name") ?? "", path });
    }
  });
  if (sheets.length > MOST_SHEETS) throw new UnreadableFile(`This file has more than ${MOST_SHEETS} sheets. Copy the ones you need into a new file.`);

  const inside: Book = {
    texts: readSharedTexts(open("xl/sharedStrings.xml") ?? "", check),
    isDate: readDateStyles(open("xl/styles.xml") ?? "", check),
    starts1904,
    checkCell: cellLimit()
  };
  const tables = sheets.map(({ name, path }) => ({ name, rows: readSheet(open(path) ?? "", inside, check) }));
  if (tables.reduce((sum, { rows }) => sum + rows.length, 0) > MOST_ROWS + MOST_SHEETS) throw new UnreadableFile(TOO_MANY_ROWS);
  return tables.filter(({ rows }) => rows.length > 0);
}

const escape = (text: string) =>
  text
    // XML has no way to write these at all.
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\r/g, "&#13;");

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

// 1 = heading, 2 = text, 3 = day, 4 = amount with Indian grouping.
const STYLES = `${XML}<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="${escape('[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;##,##0.00')}"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`;

function letters(column: number): string {
  return (column >= 26 ? letters(Math.floor(column / 26) - 1) : "") + String.fromCharCode(65 + (column % 26));
}

function writeCell(cell: WrittenCell, reference: string, style = 2): string {
  if (cell === null || cell === "") return "";
  if (typeof cell === "number") return `<c r="${reference}" s="4"><v>${cell}</v></c>`;
  if (typeof cell === "object") {
    const serial = (Date.parse(`${cell.day}T00:00:00Z`) - Date.parse("1899-12-30T00:00:00Z")) / 86_400_000;
    if (serial >= 61) return `<c r="${reference}" s="3"><v>${serial}</v></c>`;
    return writeCell(cell.day, reference);
  }
  // As text, so a program never takes it for a formula, whatever it starts with. An apostrophe that is
  // already there gets a second one, because importing takes one off.
  const text = /^'[\s']*[=+\-@＝＋－＠]/.test(cell) ? `'${cell}` : cell;
  return `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(text)}</t></is></c>`;
}

export function writeXlsx(tables: WrittenTable[]): Uint8Array<ArrayBuffer> {
  const line = (cells: WrittenCell[], number: number, style?: number) =>
    `<row r="${number}">${cells.map((cell, i) => writeCell(cell, letters(i) + number, style)).join("")}</row>`;

  const sheets = tables.map(({ headings, rows }) => {
    const widths = headings.map((heading, i) =>
      Math.min(50, 2 + rows.slice(0, 200).reduce((most, row) => Math.max(most, typeof row[i] === "string" ? row[i].length : 11), heading.length))
    );
    return `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths
      .map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`)
      .join("")}</cols><sheetData>${line(headings, 1, 1)}${rows.map((row, i) => line(row, i + 2)).join("")}</sheetData></worksheet>`;
  });

  const each = (write: (number: number) => string) => tables.map((_, i) => write(i + 1)).join("");
  return writeZip([
    ["[Content_Types].xml", `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}</Types>`],
    ["_rels/.rels", `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${DOCUMENT_LINK}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${XML}<workbook xmlns="${MAIN}" xmlns:r="${DOCUMENT_LINK}"><sheets>${each((n) => `<sheet name="${escape(tables[n - 1].name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${XML}<Relationships xmlns="${PACKAGE}/relationships">${each((n) => `<Relationship Id="rId${n}" Type="${DOCUMENT_LINK}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${tables.length + 1}" Type="${DOCUMENT_LINK}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ...sheets.map((sheet, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheet])
  ]);
}
