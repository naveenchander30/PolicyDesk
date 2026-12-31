import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type Columns, type Field, FIELDS, type ImportKind, REQUIRED } from "@policydesk/shared/import-fields";
import { type Book, type ImportPlan, type ImportSheet, type NewRecords, type PlannedRow, planImport, type RowStatus } from "@policydesk/shared/import-plan";
import { type ExcelDates, textOf } from "@policydesk/shared/import-values";
import { findHeadings, understandSheet } from "@policydesk/shared/understand-sheet";
import { fetchAllRows } from "@/lib/database";
import { readTables } from "@/lib/tables/read-table";
import { MOST_COLUMNS, type Table, timeLimit } from "@/lib/tables/table";
import { fetchLayouts, findLayout, type Layout, layoutKeys, type PastLayout } from "./import-memory";

/** How the agent wants one sheet to be read. Whatever is left out is worked out from the file. */
export type SheetChoice = {
  /** "skip" leaves the sheet out. */
  kind?: ImportKind | "skip";
  /** The number of the row with the headings, as shown in the file. */
  headingRow?: number;
  columns?: Columns;
  monthFirst?: boolean;
  /** Whether day and month are right in the dates that Excel made, or swapped. Needed only when a row asks for it. */
  excelDates?: ExcelDates;
};

export type ImportChoices = {
  /** One entry per sheet of the file, in its order. */
  sheets?: SheetChoice[];
  /** Rows to leave out, as "sheet:row". */
  leaveOut?: string[];
};

export type PreviewSheet = {
  name: string;
  /** Null when the agent has to say what this sheet is. */
  kind: ImportKind | "skip" | null;
  headingRow: number;
  headings: string[];
  /** The first value in each column, so that a heading such as "Date" can be told apart. */
  examples: string[];
  columns: Columns;
  /** Fields that several columns fit, and fields without a column. Both have to be settled first. */
  unsure: Field[];
  missing: Field[];
  /** Fields whose column was worked out from an unknown heading and the values below it. Worth a look. */
  guessed: Field[];
  /** Headings that are not imported. */
  ignored: string[];
  monthFirst: boolean;
  excelDates: ExcelDates | null;
  /** The earlier file with the same headings that this one is read like, when that makes a difference. */
  readLike: string | null;
  rowCount: number;
};

export type ImportPreview = {
  sheets: PreviewSheet[];
  rows: PlannedRow[];
  counts: Record<ImportKind, Record<RowStatus, number>>;
  /** What would be added. One row can add a client, a type and a policy. */
  adds: { insurers: string[]; insurance_types: string[]; clients: number; policies: number; payments: number };
  /** True when nothing is open and there is something to add. */
  isReady: boolean;
  /** Stands for exactly this preview. It goes back with the confirmation. */
  fingerprint: string;
};

export type ImportResult = Record<keyof NewRecords, number>;

type Preview = { preview: ImportPreview; plan: ImportPlan; state: string; layouts: Layout[] };

/** Reads the choices that a browser sent. Anything that does not fit is dropped or refused. */
export function readChoices(input: unknown): ImportChoices | null {
  if (typeof input !== "object" || input === null) return null;
  const { sheets = [], leaveOut = [] } = input as { sheets?: unknown; leaveOut?: unknown };
  if (!Array.isArray(sheets) || !Array.isArray(leaveOut) || !leaveOut.every((row) => /^\d{1,3}:\d{1,7}$/.test(String(row)))) return null;

  const choices: SheetChoice[] = [];
  for (const sheet of sheets as (Partial<SheetChoice> | null)[]) {
    const { kind, headingRow, columns, monthFirst, excelDates } = sheet ?? {};
    if (kind !== undefined && !["clients", "policies", "payments", "skip"].includes(kind)) return null;
    if (headingRow !== undefined && !Number.isInteger(headingRow)) return null;
    if (monthFirst !== undefined && typeof monthFirst !== "boolean") return null;
    // Null is what a preview says while the agent has not chosen.
    if (excelDates != null && !["right", "swapped"].includes(excelDates)) return null;
    const pairs = columns === undefined ? [] : Object.entries(columns ?? {});
    const known = new Set<string>(Object.values(FIELDS).flat());
    if (!pairs.every(([field, column]) => known.has(field) && Number.isInteger(column) && column >= 0 && column < MOST_COLUMNS)) return null;
    // Two fields in one column would be the same value twice.
    if (new Set(pairs.map(([, column]) => column)).size < pairs.length) return null;
    choices.push({ kind, headingRow, columns: columns && Object.fromEntries(pairs), monthFirst, excelDates: excelDates ?? undefined });
  }
  return { sheets: choices, leaveOut: leaveOut.map(String) };
}

type Arranged = { sheet: PreviewSheet; rows: Table["rows"] };

/** Reads a sheet like an earlier one with the same headings, unless the agent chose the columns of this one. */
function arrange(table: Table, choice: SheetChoice = {}, past: PastLayout[] = []): Arranged {
  const chosen = table.rows.findIndex(({ number }) => number === choice.headingRow);
  const found = choice.columns ? null : findLayout(table.rows, past, { top: chosen >= 0 ? chosen : undefined, kind: choice.kind });
  const usual = arrangeAs(table, choice, chosen >= 0 ? chosen : findHeadings(table.rows));
  if (!found) return usual;

  const { layout, top, columns } = found;
  const like = arrangeAs(table, { ...choice, kind: layout.kind, columns, monthFirst: choice.monthFirst ?? layout.monthFirst }, top);
  const meaning = ({ sheet }: Arranged) => JSON.stringify([
    sheet.kind, sheet.headingRow, sheet.unsure, Object.entries(sheet.columns).sort(([a], [b]) => (a < b ? -1 : 1)), sheet.monthFirst
  ]);
  if (meaning(like) !== meaning(usual)) like.sheet.readLike = layout.fileName;
  return like;
}

function arrangeAs(table: Table, choice: SheetChoice, top: number): Arranged {
  const cells = table.rows[top].cells;
  const rows = table.rows.slice(top + 1);
  const understood = choice.kind === "skip" || (choice.kind && choice.columns)
    ? null
    : understandSheet(table.name, Array.from(cells, (cell) => cell ?? null), rows.slice(0, 200).map((row) => row.cells), choice.kind);
  const kind = choice.kind ?? understood!.kind;
  const sheet: PreviewSheet = {
    name: table.name,
    kind,
    headingRow: table.rows[top].number,
    headings: Array.from(cells, (cell) => textOf(cell)),
    examples: Array.from(cells, (_, i) => textOf(rows.slice(0, 50).find((row) => textOf(row.cells[i]))?.cells[i]).slice(0, 40)),
    columns: {}, unsure: [], missing: [], guessed: [], ignored: [],
    monthFirst: choice.monthFirst ?? false,
    excelDates: choice.excelDates ?? null,
    readLike: null,
    rowCount: rows.length
  };
  if (kind === null || kind === "skip") return { sheet, rows };

  if (choice.columns) {
    sheet.columns = Object.fromEntries(Object.entries(choice.columns).filter(([field]) => FIELDS[kind].includes(field as Field)));
  } else {
    const { columns, unsure, guessed } = understood!;
    Object.assign(sheet, { columns, unsure, guessed });
  }
  sheet.missing = REQUIRED[kind].filter((field) => sheet.columns[field] === undefined && !sheet.unsure.includes(field));
  const used = new Set(Object.values(sheet.columns));
  sheet.ignored = sheet.headings.filter((heading, i) => heading && !used.has(i));
  return { sheet, rows };
}

async function fetchBook(supabase: SupabaseClient): Promise<Omit<Book, "payments">> {
  const all = <Row>(table: string, columns: string) =>
    fetchAllRows<Row>((from, to) =>
      supabase.from(table).select(columns, { count: "exact" }).order("id").range(from, to).overrideTypes<Row[], { merge: false }>()
    );
  const [clients, insuranceTypes, insurers, policies] = await Promise.all([
    all<Book["clients"][number]>("clients", "id, name, phone, email"),
    all<Book["insuranceTypes"][number]>("insurance_types", "id, name"),
    all<Book["insurers"][number]>("insurers", "id, name"),
    all<Book["policies"][number]>(
      "policies",
      "id, client_id, insurance_type_id, policy_number, vehicle_number, insurer_id, signed_on, starts_on, expires_on, " +
        "premium_amount, frequency, due_date, last_premium_on"
    )
  ]);
  return { clients, insuranceTypes, insurers, policies };
}

async function fetchPaymentsOf(supabase: SupabaseClient, policyIds: string[]): Promise<Book["payments"]> {
  const payments: Book["payments"] = [];
  // The ids go into the address, which cannot be endless.
  for (let i = 0; i < policyIds.length; i += 100) {
    payments.push(
      ...(await fetchAllRows<Book["payments"][number]>((from, to) =>
        supabase
          .from("payments")
          .select("id, policy_id, due_date, amount_due, status, amount_paid, paid_on", { count: "exact" })
          .in("policy_id", policyIds.slice(i, i + 100))
          .order("id")
          .range(from, to)
      ))
    );
  }
  return payments;
}

async function readState(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase.rpc("book_state");
  if (error) throw error;
  return data;
}

async function prepare(supabase: SupabaseClient, file: Uint8Array, choices: ImportChoices): Promise<Preview> {
  const past = await fetchLayouts(supabase);
  const inTime = timeLimit();
  const arranged = inTime((check) => readTables(file, check)).map((table, i) => arrange(table, choices.sheets?.[i], past));
  const sheets = arranged.map(({ sheet }) => sheet);
  const isSettled = ({ kind, unsure, missing }: PreviewSheet) => kind !== null && unsure.length + missing.length === 0;

  // Sheets that are not settled yet stay in their place, because rows are named by the position of their sheet.
  const planned = arranged.map(({ sheet, rows }): ImportSheet => ({
    name: sheet.name,
    kind: sheet.kind === null || sheet.kind === "skip" ? "clients" : sheet.kind,
    columns: sheet.columns,
    monthFirst: sheet.monthFirst,
    excelDates: sheet.excelDates ?? undefined,
    rows: isSettled(sheet) && sheet.kind !== "skip" ? rows : []
  }));

  // Asked for first: whatever is added while the rest is loading makes the import stop.
  const state = await readState(supabase);
  const book = await fetchBook(supabase);
  const leftOut = new Set(choices.leaveOut);
  const plans = (payments: Book["payments"]) => inTime((eachRow) => planImport(planned, { ...book, payments }, { leftOut, eachRow }));
  const plan = plans(await fetchPaymentsOf(supabase, plans([]).policiesUsed));

  const none = (): Record<RowStatus, number> => ({ new: 0, exists: 0, problem: 0, "left-out": 0 });
  const counts = { clients: none(), policies: none(), payments: none() };
  plan.rows.forEach(({ kind, status }) => counts[kind][status]++);
  const { records } = plan;
  const adds = {
    insurers: records.insurers.map(({ name }) => name),
    insurance_types: records.insurance_types.map(({ name }) => name),
    clients: records.clients.length,
    policies: records.policies.length,
    payments: records.payments.length
  };

  return {
    plan,
    state,
    layouts: sheets.flatMap(({ kind, headings, columns, monthFirst }) => (kind ? [{ headings: layoutKeys(headings), kind, columns, monthFirst }] : [])),
    preview: {
      sheets,
      rows: plan.rows,
      counts,
      adds,
      isReady:
        sheets.every(isSettled) && !plan.rows.some(({ status }) => status === "problem") &&
        adds.clients + adds.policies + adds.payments > 0,
      fingerprint: createHash("sha256").update(JSON.stringify([state, sheets, plan])).digest("hex")
    }
  };
}

/** Works out what an import would do. Nothing is written. */
export async function previewImport(supabase: SupabaseClient, file: Uint8Array, choices: ImportChoices): Promise<ImportPreview> {
  return (await prepare(supabase, file, choices)).preview;
}

/** Gives every new record its id, and points the others at it. */
function withIds(records: NewRecords): Record<keyof NewRecords, object[]> {
  const ids = new Map<string, string>();
  for (const list of Object.values(records)) for (const { ref } of list) ids.set(ref, randomUUID());
  const real = (id: string) => ids.get(id) ?? id;
  const rename = <Row extends { ref: string }>({ ref, ...row }: Row) => ({ id: real(ref), ...row });
  return {
    insurers: records.insurers.map(rename),
    insurance_types: records.insurance_types.map(rename),
    clients: records.clients.map(rename),
    policies: records.policies.map((policy) =>
      rename({ ...policy, client_id: real(policy.client_id), insurance_type_id: real(policy.insurance_type_id), insurer_id: policy.insurer_id && real(policy.insurer_id) })
    ),
    payments: records.payments.map((payment) => rename({ ...payment, policy_id: real(payment.policy_id) }))
  };
}

export type ImportAnswer = { added: ImportResult } | { changed: ImportPreview };

/**
 * Writes the import that the agent confirmed, all of it or nothing. `id` is chosen
 * by the browser: when an answer gets lost, trying again gives the same answer.
 * "changed" means that the preview is not true any more and has to be looked at again.
 */
export async function runImport(
  supabase: SupabaseClient,
  { id, fileName, file, choices, fingerprint }: {
    id: string; fileName: string; file: Uint8Array; choices: ImportChoices; fingerprint: string;
  }
): Promise<ImportAnswer> {
  const { data: earlier, error } = await supabase.from("imports").select("added, undone_at").eq("id", id).maybeSingle();
  if (error) throw error;
  if (earlier && !earlier.undone_at) return { added: earlier.added };

  const { preview, plan, state, layouts } = await prepare(supabase, file, choices);
  // Taken back since, perhaps on another device. Its records are not there, and the id is used up.
  if (earlier || !preview.isReady || preview.fingerprint !== fingerprint) return { changed: preview };

  const answer = await supabase.rpc("run_import", { p_id: id, p_state: state, p_file_name: fileName, p_records: withIds(plan.records) });
  if (answer.error) throw answer.error;
  if (answer.data) {
    // The import is done. If this fails, the next file of this kind only asks again.
    await supabase.from("imports").update({ layouts }).eq("id", id);
    return { added: answer.data };
  }
  return { changed: (await prepare(supabase, file, choices)).preview };
}

export type PastImport = {
  id: string;
  file_name: string;
  added: ImportResult;
  created_at: string;
  undone_at: string | null;
  /** Its active policies that have no payments, and for which none are created. */
  withoutPayments: number;
};

/** Latest first. */
export async function fetchImports(supabase: SupabaseClient): Promise<PastImport[]> {
  const { data, error } = await supabase
    .from("imports")
    .select("id, file_name, added, created_at, undone_at")
    .order("created_at", { ascending: false })
    .order("id")
    .limit(50);
  if (error) throw error;
  if (data.length === 0) return [];

  const waiting = await fetchAllRows<{ import_id: string; payments: { id: string }[] }>((from, to) =>
    supabase
      .from("policies")
      .select("import_id, payments(id)", { count: "exact" })
      .in("import_id", data.map(({ id }) => id))
      .eq("auto_instalments", false)
      .eq("status", "active")
      .limit(1, { referencedTable: "payments" })
      .order("id")
      .range(from, to)
  );
  return data.map((row) => ({ ...row, withoutPayments: waiting.filter(({ import_id, payments }) => import_id === row.id && payments.length === 0).length }));
}

/** What was done with imported records since the import. */
export type WorkSince = Record<
  "changed_clients" | "changed_policies" | "changed_payments" | "added_policies" | "added_payments" | "reminders" | "permissions"
  | "commission_rates",
  number
>;

/** Takes an import back. When that would lose later work, nothing happens and the answer says which. */
export async function undoImport(supabase: SupabaseClient, id: string, accepted: WorkSince | null): Promise<WorkSince | null> {
  const { data, error } = await supabase.rpc("undo_import", { p_id: id, p_accept: accepted });
  if (error) throw error;
  return data;
}
