// What a sheet holds and which column is which. Headings that are known are taken as they are. The rest is worked out
// by the small network in column-model.ts, and `guessed` says so, because the agent should look at those.
import { CLASSES, describeColumns, run, type Weights } from "./column-model";
import { COLUMN_WEIGHTS } from "./column-weights";
import { type ColumnMatch, type Field, FIELDS, findHeadingRow, guessKind, type ImportKind, matchColumns } from "./import-fields";
import { type Cell, textOf } from "./import-values";

/** How sure the network has to be. Below this the column is left for the agent to choose. */
const SURE = 0.7;
/** A row of headings has to be clearer, because titles and first rows with values stand next to it. */
const SURE_HEADING = 0.8;
const ROWS_TO_SEARCH = 15;

export type Understood = ColumnMatch & {
  /** Fields whose column the network found. */
  guessed: Field[];
};

let weights: Weights | undefined;
/** Unpacked when the first file comes. */
const learned = () =>
  (weights ??= Object.fromEntries(
    Object.entries(COLUMN_WEIGHTS).map(([name, [step, bytes]]) => [
      name, Float64Array.from(atob(bytes), (byte) => ((byte.charCodeAt(0) << 24) >> 24) * step)
    ])
  ) as unknown as Weights);

/** The most likely meaning of each column. */
function meaningsOf(headings: Cell[], rows: Cell[][], kind: ImportKind) {
  return describeColumns(headings, rows, kind).map((input) => {
    if (input.pieces.length === 0 && !rows.some((_, at) => at < 40 && input.look.some(Boolean))) return { field: null, chance: 0 };
    const { chances } = run(input, learned());
    const best = chances.indexOf(Math.max(...chances));
    const field = CLASSES[best];
    return { field: field !== "other" && FIELDS[kind].includes(field) ? field : null, chance: chances[best] };
  });
}

/** Finds the columns of a sheet of this kind. `rows` are the cells below the headings. */
export function understandColumns(headings: Cell[], rows: Cell[][], kind: ImportKind): Understood {
  const known = matchColumns(headings, kind);
  const columns = { ...known.columns };
  const unsure = [...known.unsure];
  const guessed: Field[] = [];
  const taken = new Set(Object.values(columns));
  const meanings = meaningsOf(headings, rows, kind);

  for (const field of FIELDS[kind]) {
    if (columns[field] !== undefined || unsure.includes(field)) continue;
    const fitting = meanings.flatMap((meaning, i) => (meaning.field === field && meaning.chance >= SURE && !taken.has(i) ? [i] : []));
    if (fitting.length > 1) unsure.push(field);
    if (fitting.length !== 1) continue;
    columns[field] = fitting[0];
    guessed.push(field);
  }
  return { columns, unsure, guessed };
}

const OF_A_POLICY: Field[] = ["policyNumber", "insurer", "vehicleNumber", "signedOn", "startsOn", "expiresOn", "premium", "frequency", "lastPremiumOn", "policyStatus"];

/** A sheet that lacks a column it needs can still be clear from the others. The agent is then asked for that column only. */
function likelyKind(match: (kind: ImportKind) => ColumnMatch): ImportKind | null {
  const has = (kind: ImportKind, fields: Field[]) => {
    const { columns, unsure } = match(kind);
    return fields.filter((field) => columns[field] !== undefined || unsure.includes(field)).length;
  };
  if (has("payments", ["paidOn", "amountPaid", "paymentStatus"]) > 0 && has("payments", ["amountDue", "dueDate"]) > 0) return "payments";
  if (has("policies", ["clientName", "policyNumber"]) > 0 && has("policies", OF_A_POLICY) > 1) return "policies";
  return null;
}

/** The same, and first what the sheet is about. Null when that is not clear. */
export function understandSheet(name: string, headings: Cell[], rows: Cell[][], chosen?: ImportKind): Understood & { kind: ImportKind | null } {
  const found = new Map<ImportKind, Understood>();
  const match = (kind: ImportKind) => {
    if (!found.has(kind)) found.set(kind, understandColumns(headings, rows, kind));
    return found.get(kind)!;
  };
  const kind = chosen ?? guessKind(name, headings, match) ?? likelyKind(match);
  return kind ? { kind, ...match(kind) } : { kind, columns: {}, unsure: [], guessed: [] };
}

/** The row with the headings, also when hardly any of them is known. */
export function findHeadings(rows: { cells: Cell[] }[]): number {
  const known = findHeadingRow(rows);
  if (known > 0 || rows.length === 0) return known;
  const clear = rows.slice(0, ROWS_TO_SEARCH).map(({ cells }) => {
    // Headings are words. A row with numbers or dates in it holds values.
    if (cells.some((cell) => cell !== null && typeof cell !== "string")) return 0;
    const words = cells.map((cell) => (/\d{3}|@/.test(textOf(cell)) ? null : cell));
    return Math.max(...(Object.keys(FIELDS) as ImportKind[]).map((kind) =>
      new Set(meaningsOf(words, [], kind).filter(({ field, chance }) => field && chance >= SURE_HEADING).map(({ field }) => field)).size
    ));
  });
  const most = Math.max(...clear);
  return most >= 2 ? clear.indexOf(most) : 0;
}
