// How well columns are recognised in sheets that the network has not seen: npm run score -w @policydesk/shared -- <file>
// Prints numbers only, unless --show asks for the mistakes. Looking at them ends the use of that file as a blind test.
import { readFileSync } from "node:fs";
import type { Field, ImportKind } from "../src/import-fields";
import { findHeadingRow, guessKind, matchColumns } from "../src/import-fields";
import type { Cell } from "../src/import-values";
import { findHeadings, understandSheet } from "../src/understand-sheet";

type TestSheet = { name: string; kind: ImportKind; above: Cell[][]; columns: { heading: Cell; field: Field | null; values: Cell[] }[] };

const [file, ...options] = process.argv.slice(2);
const sheets: TestSheet[] = JSON.parse(readFileSync(file, "utf8"));
const show = options.includes("--show");

for (const way of ["rules", "network"] as const) {
  const count = { right: 0, wrong: 0, asked: 0, missed: 0, extra: 0, kind: 0, row: 0, whole: 0 };
  for (const { name, kind, above, columns } of sheets) {
    const headings = columns.map(({ heading }) => heading);
    const rows = [...above, headings, ...columns[0].values.map((_, i) => columns.map(({ values }) => values[i]))].map((cells) => ({ cells }));
    const top = way === "rules" ? findHeadingRow(rows) : findHeadings(rows);
    if (top === above.length) count.row++;
    const below = rows.slice(above.length + 1).map(({ cells }) => cells);
    const guessed = way === "rules" ? guessKind(name, headings) : understandSheet(name, headings, below).kind;
    if (guessed === kind) count.kind++;
    const { columns: found, unsure } = way === "rules" ? matchColumns(headings, kind) : understandSheet(name, headings, below, kind);
    let isWhole = true;
    columns.forEach(({ heading, field }, i) => {
      const said = (Object.keys(found) as Field[]).find((other) => found[other] === i) ?? null;
      const outcome = said === field ? (field ? "right" : null)
        : said ? (field ? "wrong" : "extra")
        : unsure.includes(field!) ? "asked" : "missed";
      if (!outcome) return;
      count[outcome]++;
      if (outcome !== "right") isWhole = false;
      if (show && way === "network" && outcome !== "right") console.log(outcome.padEnd(7), kind.padEnd(9), JSON.stringify(heading), "is", field, "said", said, JSON.stringify(columns[i].values.slice(0, 3)));
    });
    if (isWhole) count.whole++;
  }
  console.log(way, `of ${sheets.length} sheets and ${sheets.flatMap(({ columns }) => columns.filter(({ field }) => field)).length} columns with a meaning:`, count);
}
