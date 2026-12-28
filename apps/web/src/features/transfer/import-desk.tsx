"use client";

import Link from "next/link";
import { type ChangeEvent, type DragEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { ImportPayments } from "./import-payments";
import { ImportRows } from "./import-rows";
import { ImportSheet } from "./import-sheet";
import { addedInWords, excelDoubtOf, listInWords, resultOf } from "./import-words";
import { UndoImport } from "./undo-import";
import { useImport } from "./use-import";

type ImportDeskProps = {
  /** Without any client there is an empty file to offer, with the headings in place. */
  isNew: boolean;
  /** What else the page has. It makes room while a file is being checked. */
  children: ReactNode;
};

/** Choosing a file, checking what PolicyDesk understood, and the result. */
export function ImportDesk({ isNew, children }: ImportDeskProps) {
  const current = useImport();
  const { file, preview, error, busy, done, leaveOut } = current;
  const heading = useRef<HTMLHeadingElement>(null);

  // What was pressed is gone, so the keyboard and screen readers go on at the new part.
  const step = done ? "done" : preview ? "check" : "choose";
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current !== step) heading.current?.focus();
    lastStep.current = step;
  }, [step]);

  if (done) {
    return (
      <div className="import-desk">
        <h2 ref={heading} tabIndex={-1}>Your book is in PolicyDesk</h2>
        <p>Added {addedInWords(done.added)} from {done.fileName}.</p>
        {done.added.policies > 0 && <ImportPayments importId={done.id} />}
        <div className="panel-actions">
          <Link className="button" href="/today">See Today</Link>
          <Link className="button button-secondary" href="/clients">See the clients</Link>
        </div>
        <button className="quiet-button" onClick={current.startOver}>Import another file</button>
        <UndoImport id={done.id} fileName={done.fileName} onUndone={current.startOver} />
      </div>
    );
  }

  if (!preview) {
    return (
      <>
        <ChooseFile file={file} isBusy={busy !== null} error={error} onChoose={current.choose} onTryAgain={current.lookAgain} isNew={isNew} />
        {children}
      </>
    );
  }

  const sheetsOpen = preview.sheets.filter(({ kind, missing }, i) => kind === null || missing.length > 0 || current.openFields(i).length > 0).length;
  const problems = preview.rows.filter(({ status }) => status === "problem").length;
  const doubts = preview.sheets.map((_, i) => preview.rows.filter(({ sheet }) => sheet === i).map(excelDoubtOf).find(Boolean));
  const isInDoubt = doubts.some(Boolean);
  const names = [
    { what: "insurance types", list: preview.adds.insurance_types },
    { what: "insurers", list: preview.adds.insurers }
  ].filter(({ list }) => list.length > 0);
  const adds = addedInWords(resultOf(preview));

  return (
    <div className="import-desk" aria-busy={busy === "reading"}>
      <div className="section-heading">
        <h2 ref={heading} tabIndex={-1}>Check {file!.name}</h2>
        <button className="quiet-button" onClick={current.startOver} disabled={busy === "importing"}>Choose another file</button>
      </div>
      <p className="import-help">Nothing is saved yet.</p>

      {preview.sheets.map((sheet, i) => (
        <ImportSheet
          key={i}
          sheet={sheet}
          open={current.openFields(i)}
          hasSeveralSheets={preview.sheets.length > 1}
          doubt={doubts[i]}
          disabled={busy !== null}
          onChange={(change) => current.changeSheet(i, change)}
          onColumn={(field, column) => current.changeColumn(i, field, column)}
        />
      ))}

      <ImportRows preview={preview} isInDoubt={isInDoubt} leaveOut={leaveOut} disabled={busy !== null} onLeaveOut={current.changeLeaveOut} />

      <div className="import-confirm">
        {names.map(({ what, list }) => (
          <p key={what}>
            New {what}: <b>{listInWords(list)}</b>. {list.length > 1 && "If two of them mean the same, correct the file first."}
          </p>
        ))}
        {error && <p className="field-error" role="alert">{error}</p>}
        <p role="status">
          {busy === "reading"
            ? "Reading the file again..."
            : sheetsOpen > 0
              ? "First say above which column is which."
              : isInDoubt
              ? "First say above whether Excel swapped day and month."
              : problems > 0
                ? `${problems === 1 ? "1 row has a problem" : `${problems.toLocaleString("en-IN")} rows have problems`}. Correct or leave out first.`
                : !preview.isReady && "Everything in this file is already in PolicyDesk."}
        </p>
        <button className="button" onClick={current.confirm} disabled={busy !== null || !preview.isReady || sheetsOpen > 0}>
          {busy === "importing" ? "Adding..." : adds ? `Add ${adds}` : "Nothing to add"}
        </button>
      </div>
    </div>
  );
}

type ChooseFileProps = {
  file: File | null;
  isBusy: boolean;
  error: string | null;
  onChoose: (file: File) => void;
  onTryAgain: () => void;
  isNew: boolean;
};

function ChooseFile({ file, isBusy, error, onChoose, onTryAgain, isNew }: ChooseFileProps) {
  const [isOver, setIsOver] = useState(false);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    // Emptied, so that the same file can be chosen again after it was corrected.
    event.target.value = "";
    if (chosen) onChoose(chosen);
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setIsOver(false);
    const dropped = event.dataTransfer.files[0];
    if (dropped) onChoose(dropped);
  }

  return (
    <section className="import-desk" aria-label="Choose a file">
      <p>Bring your clients, policies and payments from Excel. You see everything first, and one button takes it all back.</p>
      <label
        className="file-drop"
        data-over={isOver || undefined}
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={handleDrop}
      >
        <span className="button">{isBusy ? `Reading ${file?.name ?? "the file"}...` : "Choose your Excel or CSV file"}</span>
        <input className="visually-hidden" type="file" accept=".xlsx,.csv,.txt,.xls" onChange={handleChange} disabled={isBusy} aria-describedby="file-help" />
        <span className="is-wide">or drop it here</span>
      </label>
      {error && (
        <p className="field-error" role="alert">
          {error} {file && <button className="quiet-button" onClick={onTryAgain}>Try again</button>}
        </p>
      )}
      <p id="file-help" className="quiet">
        Your own file is fine. PolicyDesk finds the columns by their headings.
        {isNew && <> No file yet? <a href="/api/export" download>Get an empty one with the right headings</a>.</>}
      </p>
    </section>
  );
}
