"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { Columns, Field } from "@policydesk/shared/import-fields";
import { answerOf } from "@/lib/api";
import { newId } from "@/lib/new-id";
import type { ImportPreview, ImportResult, SheetChoice } from "./import.server";

/** What the agent chose for a sheet. `open` are the fields that several columns fit and that they have not answered yet. */
type Choice = SheetChoice & { open: Field[] };

export type Done = { id: string; fileName: string; added: ImportResult };

/**
 * One import, from the file to the result. The file stays in the browser and goes along with every request, so nothing
 * is kept on the server before the agent has confirmed.
 */
export function useImport() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [leaveOut, setLeaveOut] = useState<string[]>([]);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"reading" | "importing" | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  // Belongs to one preview. Trying the same again must not import twice.
  const importId = useRef("");
  // Two changes in a row: only the answer to the later one counts.
  const latest = useRef(0);

  function formOf(file: File, choices: Choice[], leaveOut: string[], more: object = {}) {
    const form = new FormData();
    form.set("file", file);
    const sheets = choices.map(({ open: _, ...choice }) => choice);
    form.set("options", JSON.stringify({ sheets, leaveOut, ...more }));
    return form;
  }

  function accept(next: ImportPreview, choices: Choice[]) {
    importId.current = newId();
    setPreview(next);
    setChoices(next.sheets.map((sheet, i) => ({
      kind: sheet.kind ?? undefined,
      headingRow: sheet.headingRow,
      monthFirst: sheet.monthFirst,
      excelDates: sheet.excelDates ?? undefined,
      columns: choices[i]?.columns,
      // Once one column is chosen by hand, the server takes all others as given.
      open: choices[i]?.columns ? choices[i].open : sheet.unsure
    })));
  }

  async function look(file: File, choices: Choice[], leaveOut: string[]) {
    const request = ++latest.current;
    setError(null);
    setBusy("reading");
    if (!(await isUnchanged(file))) return forget(file);
    const answer = await answerOf<ImportPreview>("/api/import/preview", "POST", formOf(file, choices, leaveOut));
    if (request !== latest.current) return;
    setBusy(null);
    if (answer.error) return setError(answer.error);
    setLeaveOut(leaveOut);
    accept(answer.answer as ImportPreview, choices);
  }

  /** The same file can only be read again as long as nobody has saved it anew. */
  const isUnchanged = (file: File) => file.slice(0, 1).arrayBuffer().then(() => true, () => false);

  function forget({ name }: File) {
    setFile(null);
    setPreview(null);
    setBusy(null);
    setError(`${name} was changed since you chose it. Choose it again.`);
  }

  return {
    file, preview, error, busy, done, leaveOut,
    openFields: (index: number): Field[] => choices[index]?.open ?? [],

    choose(next: File) {
      setFile(next);
      setPreview(null);
      setChoices([]);
      setLeaveOut([]);
      setDone(null);
      void look(next, [], []);
    },

    /** Another kind or another row with headings gives the columns another meaning, so they are matched again. */
    changeSheet(index: number, change: Pick<SheetChoice, "kind" | "headingRow" | "monthFirst" | "excelDates">) {
      const keepsColumns = change.kind === undefined && change.headingRow === undefined;
      const next = choices.map((choice, i) =>
        i === index ? { ...choice, ...change, ...(!keepsColumns && { columns: undefined }) } : choice
      );
      void look(file!, next, leaveOut);
    },

    changeColumn(index: number, field: Field, column: number | null) {
      const columns: Columns = { ...preview!.sheets[index].columns };
      delete columns[field];
      if (column !== null) {
        // A column can only be one thing. Whatever used it before is open again.
        (Object.keys(columns) as Field[]).forEach((other) => columns[other] === column && delete columns[other]);
        columns[field] = column;
      }
      const next = choices.map((choice, i) => (i === index ? { ...choice, columns, open: choice.open.filter((other) => other !== field) } : choice));
      void look(file!, next, leaveOut);
    },

    changeLeaveOut: (next: string[]) => void look(file!, choices, next),
    lookAgain: () => void look(file!, choices, leaveOut),

    async confirm() {
      setBusy("importing");
      setError(null);
      if (!(await isUnchanged(file!))) return forget(file!);
      const { status, answer, error } = await answerOf<{ added: ImportResult; preview: ImportPreview }>(
        "/api/import",
        "POST",
        formOf(file!, choices, leaveOut, { id: importId.current, fingerprint: preview!.fingerprint })
      );
      setBusy(null);
      if (!error && answer.added) {
        setDone({ id: importId.current, fileName: file!.name, added: answer.added });
        router.refresh();
        return;
      }
      if (status === 409 && answer.preview) accept(answer.preview, choices);
      // Without a clear answer it may have worked. The same id makes trying again safe.
      setError(status === 0 ? `${error} Pressing the button again is safe: nothing is added twice.` : (error ?? null));
    },

    startOver() {
      latest.current++;
      setFile(null);
      setPreview(null);
      setError(null);
      setBusy(null);
      setDone(null);
    }
  };
}
