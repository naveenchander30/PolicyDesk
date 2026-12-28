// @vitest-environment node

import { describe, expect, it } from "vitest";
import { textOf } from "@policydesk/shared/import-values";
import { writeCsv } from "./csv";
import { readTables } from "./read-table";
import { MOST_ROWS, timeLimit, type WrittenCell } from "./table";
import { writeXlsx } from "./xlsx";
import { writeZip } from "./zip";

const bytes = (text: string) => new TextEncoder().encode(text);
const csv = (text: string) => readTables(bytes(text))[0]?.rows.map(({ cells }) => cells);

describe("CSV files", () => {
  it("reads quotes, line breaks inside a cell, and rows by their line in the file", () => {
    expect(readTables(bytes('Name,Notes\r\n"Rao, Asha","says ""hi""\nand more"\r\n\r\nBela,\r\n'))[0].rows).toEqual([
      { number: 1, cells: ["Name", "Notes"] },
      { number: 2, cells: ["Rao, Asha", 'says "hi"\nand more'] },
      { number: 5, cells: ["Bela", null] }
    ]);
  });
  it("finds the separator, which depends on the country of the computer", () => {
    expect(csv("Name;Premium\nAsha;1,50,000")).toEqual([["Name", "Premium"], ["Asha", "1,50,000"]]);
    expect(csv("Name\tPhone\nAsha\t1")).toEqual([["Name", "Phone"], ["Asha", "1"]]);
    expect(csv("Title only\nName,Phone\nAsha,1")?.[1]).toEqual(["Name", "Phone"]);
  });
  it("reads the encodings that Excel writes", () => {
    const wide = (text: string) => new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...text].map((c) => c.charCodeAt(0))).buffer)]);
    expect(csv("\ufeffनाम,x\nआशा,y")?.[1]).toEqual(["आशा", "y"]);
    expect(readTables(wide("Name\tx\nआशा\ty"))[0].rows[1].cells).toEqual(["आशा", "y"]);
    expect(readTables(new Uint8Array([...bytes("Name,x\nRen"), 0xe9, ...bytes(",y")]))[0].rows[1].cells).toEqual(["René", "y"]);
  });
  it("refuses a quotation mark that never closes, instead of swallowing the rest", () => {
    expect(() => csv('Name,x\n"Asha,1\nBela,2')).toThrow(/line 2 is never closed/);
  });
  it("reads a large hostile file in time that grows with its size only", () => {
    const start = Date.now();
    csv(`a${'"" ,'.repeat(1_000_000)}`);
    expect(Date.now() - start).toBeLessThan(3000);
  });
});

const cells: WrittenCell[] = ["Asha & <Bela> \"x\"", "आशा 😀", "+919876543210", "=1+1", "'=x", "00123", 150000.5, 12, { day: "2026-12-15" }, { day: "2028-02-29" }, null, " two\nlines "];

describe("Excel files", () => {
  const table = { name: "Clients", headings: cells.map((_, i) => `H${i}`), rows: [cells] };

  it("reads back what it writes", () => {
    const [read] = readTables(writeXlsx([table]));
    expect(read.name).toBe("Clients");
    expect(read.rows[1].cells).toEqual([...cells.slice(0, 4), "''=x", ...cells.slice(5)]);
    expect(textOf(read.rows[1].cells[4])).toBe("'=x");
  });

  const file = (parts: Record<string, string>) =>
    writeZip(Object.entries({
      "xl/workbook.xml": '<workbook xmlns:r="r"><sheets><sheet name="A" sheetId="1" r:id="r1"/><sheet name="Secret" state="hidden" r:id="r2"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="r1" Target="worksheets/a.xml"/><Relationship Id="r2" Target="/xl/worksheets/b.xml"/></Relationships>',
      "xl/worksheets/b.xml": '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>',
      ...parts
    }));
  const sheet = (rows: string) => `<x:worksheet xmlns:x="m"><x:sheetData>${rows}</x:sheetData></x:worksheet>`;

  it("reads shared and formatted text, results of formulas, dates, gaps, and only visible sheets", () => {
    const tables = readTables(file({
      "xl/sharedStrings.xml": "<sst><si><t>Asha</t></si><si><r><t>Be</t></r><r><t xml:space=\"preserve\">la </t></r><rPh><t>no</t></rPh></si></sst>",
      "xl/styles.xml": '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="[$-409]d\\-mmm\\-yy;@"/><numFmt numFmtId="171" formatCode="&quot;day&quot; 0.00"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>',
      "xl/worksheets/a.xml": sheet(
        '<x:row r="3"><x:c r="B3" t="s"><x:v>0</x:v></x:c><x:c r="D3" t="s"><x:v>1</x:v></x:c></x:row><x:row r="4"/>' +
          '<x:row r="7"><x:c r="A7" s="1"><x:v>46371</x:v></x:c><x:c r="B7" s="2"><x:v>46371.5</x:v></x:c><x:c r="C7" s="3"><x:v>46371</x:v></x:c>' +
          '<x:c r="D7" t="str"><x:f>1+1</x:f><x:v>two</x:v></x:c><x:c r="E7"><x:v>9.87654321E9</x:v></x:c></x:row>'
      )
    }));
    expect(tables).toEqual([{ name: "A", rows: [
      { number: 3, cells: [null, "Asha", null, "Bela "] },
      { number: 7, cells: [{ day: "2026-12-15" }, { day: "2026-12-15" }, 46371, "two", 9876543210] }
    ] }]);
  });

  it("knows files that count their days from 1904", () => {
    const [table1904] = readTables(file({
      "xl/workbook.xml": '<workbook xmlns:r="r"><workbookPr date1904="1"/><sheets><sheet name="A" r:id="r1"/></sheets></workbook>',
      "xl/styles.xml": '<styleSheet><cellXfs><xf numFmtId="14"/></cellXfs></styleSheet>',
      "xl/worksheets/a.xml": sheet('<x:row><x:c s="0"><x:v>44909</x:v></x:c></x:row>')
    }));
    expect(table1904.rows[0].cells).toEqual([{ day: "2026-12-15" }]);
  });

  it("stops a file that unpacks to far more than its size", () => {
    const bomb = file({ "xl/worksheets/a.xml": "<a>" + " ".repeat(60_000_000) });
    expect(bomb.length).toBeLessThan(100_000);
    expect(() => readTables(bomb)).toThrow(/too large when unpacked/);
  });

  it("does not believe the sizes that a file states", () => {
    const packed = file({ "xl/worksheets/a.xml": "<a>" + " ".repeat(60_000_000) });
    const view = Buffer.from(packed.buffer);
    for (let at = view.indexOf("PK\u0001\u0002"); at >= 0; at = view.indexOf("PK\u0001\u0002", at + 1)) view.writeUInt32LE(10, at + 24);
    expect(() => readTables(packed)).toThrow(/too large when unpacked/);
  });

  it.each([
    ["a document type", { "xl/worksheets/a.xml": '<!DOCTYPE x [<!ENTITY a "aaaa">]><x/>' }],
    ["an open tag", { "xl/worksheets/a.xml": "<worksheet " + "<a ".repeat(3000) }],
    ["an endless tag", { "xl/worksheets/a.xml": `<a b="${"x".repeat(20_000)}">` }],
    ["an open comment", { "xl/worksheets/a.xml": "<!-- " }]
  ])("refuses %s", (_, parts) => expect(() => readTables(file(parts))).toThrow(/damaged/));

  it("tells a formula without a result from an empty cell", () => {
    const [{ rows }] = readTables(file({
      "xl/worksheets/a.xml": sheet(
        '<x:row><x:c><x:f>C2*12</x:f></x:c><x:c><x:f t="shared" si="0"/><x:v/></x:c><x:c t="str"><x:f>""</x:f><x:v></x:v></x:c>' +
          '<x:c t="e"><x:f>A9</x:f><x:v>#REF!</x:v></x:c><x:c t="e"><x:f>A9</x:f><x:v>#N/A</x:v></x:c><x:c><x:f>0*1</x:f><x:v>0</x:v></x:c><x:c/></x:row>'
      )
    }));
    expect(rows[0].cells).toEqual([{ noResult: true }, { noResult: true }, null, { noResult: true }, "#N/A", 0]);
  });

  const repeated = (text: string, rows: number) => file({
    "xl/sharedStrings.xml": `<sst><si><t>${text}</t></si></sst>`,
    "xl/worksheets/a.xml": sheet('<x:row><x:c t="s"><x:v>0</x:v></x:c></x:row>'.repeat(rows))
  });

  it("refuses a cell that is longer than Excel allows, and says where it is", () => {
    expect(() => readTables(repeated("x".repeat(32_768), 1))).toThrow(/row 1 has more than 32,767 letters/);
    expect(() => readTables(bytes(`Name\n${"(".repeat(32_768)}`))).toThrow(/row 2 has more than 32,767 letters/);
    expect(readTables(repeated("x".repeat(32_767), 1))).toHaveLength(1);
  });

  it("refuses a tiny file that shows the same long text everywhere", () => {
    const tiny = repeated("x".repeat(30_000), 9000);
    expect(tiny.length).toBeLessThan(10_000);
    expect(() => readTables(tiny)).toThrow(/too large when unpacked/);
  });

  it("is not kept busy by a number format full of brackets", () => {
    const start = performance.now();
    readTables(file({
      "xl/styles.xml": `<styleSheet><numFmts>${`<numFmt numFmtId="170" formatCode="${"[".repeat(9900)}"/>`.repeat(50)}</numFmts><cellXfs>${'<xf numFmtId="170"/>'.repeat(500)}</cellXfs></styleSheet>`,
      "xl/worksheets/a.xml": sheet("")
    }));
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it("stops when the time is used up, counted over all pieces of work", async () => {
    const inTime = timeLimit(60);
    const work = (ms: number) => inTime((check) => {
      for (const end = performance.now() + ms; performance.now() < end;) check();
      return "done";
    });
    expect(work(20)).toBe("done");
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(work(20)).toBe("done");
    expect(() => work(200)).toThrow(/takes too long/);
    const large = file({ "xl/worksheets/a.xml": `<a>${"<c/>".repeat(100_000)}</a>` });
    expect(() => timeLimit(1)((check) => readTables(large, check))).toThrow(/takes too long/);
  });

  it("refuses more rows than it can import", () => {
    const many = sheet("<x:row><x:c><x:v>1</x:v></x:c></x:row>".repeat(MOST_ROWS + 5));
    expect(() => readTables(file({ "xl/worksheets/a.xml": many }))).toThrow(/more than 10,000 rows/);
  });

  it("answers every damaged file with a reason, and never hangs", () => {
    const good = Buffer.from(writeXlsx([table]));
    for (let i = 0; i < good.length; i += 7) {
      const broken = Uint8Array.from(good);
      broken[i] ^= 0xff;
      try {
        readTables(broken);
      } catch (error) {
        expect((error as Error).constructor.name, `byte ${i}: ${error}`).toBe("UnreadableFile");
      }
      try {
        readTables(Uint8Array.from(good.subarray(0, i)));
      } catch (error) {
        expect((error as Error).constructor.name, `cut at ${i}: ${error}`).toBe("UnreadableFile");
      }
    }
  });

  it("says what to do with old, locked and wrong files", () => {
    expect(() => readTables(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2]))).toThrow(/password.*\.xls/);
    expect(() => readTables(bytes("%PDF-1.7"))).toThrow(/not an Excel/);
    expect(() => readTables(bytes("<html><table>"))).toThrow(/web page/);
    expect(() => readTables(writeZip([["word/document.xml", "<a/>"]]))).toThrow(/not an Excel/);
    expect(readTables(bytes("\n \n"))).toEqual([]);
  });
});

describe("exports that a spreadsheet opens", () => {
  it.each(["=HYPERLINK(1)", "+91 98765", "-1+1", "@SUM(1)", "\t=1", " =1", "＝1", "'=1"])("does not let %j run", (text) => {
    const line = new TextDecoder().decode(writeCsv({ name: "x", headings: ["H"], rows: [[text]] })).split("\r\n")[1];
    expect(line.replace(/^"/, "")).toMatch(/^'/);
    expect(textOf(readTables(writeCsv({ name: "x", headings: ["H"], rows: [[text]] }))[0].rows[1].cells[0])).toBe(textOf(text.replace(/^'/, "''")));
  });
  it("writes a CSV file that reads back the same", () => {
    const [read] = readTables(writeCsv({ name: "x", headings: ["A", "B", "C", "D", "E", "F"], rows: [["Rao, \"A\"", "x\ny", 1250.5, { day: "2026-12-05" }, null, "आशा"]] }));
    expect(read.rows[1].cells).toEqual(['Rao, "A"', "x\ny", "1250.5", "05/12/2026", null, "आशा"]);
  });
});
