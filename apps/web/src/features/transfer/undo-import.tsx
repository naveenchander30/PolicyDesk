"use client";

import { useUndoImport } from "./use-undo-import";
import { workInWords } from "./import-words";

type UndoImportProps = { id: string; fileName: string; onUndone?: () => void };

/** The button that takes an import back, and the question that follows when later work would be lost. */
export function UndoImport({ id, fileName, onUndone }: UndoImportProps) {
  const { undo, cancel, lost, error, isBusy } = useUndoImport({ id, fileName, onUndone });

  return (
    <div className="undo-import">
      {error && <p className="field-error" role="alert">{error}</p>}
      {lost ? (
        <div className="confirm" role="alertdialog" aria-label={`Remove everything from ${fileName}`}>
          <p>You have worked with these records since, and that would be lost too:</p>
          <ul className="plain-list">{workInWords(lost).map((line) => <li key={line}>{line}</li>)}</ul>
          <div className="form-actions">
            <button type="button" onClick={undo} disabled={isBusy}>{isBusy ? "Removing..." : "Remove it all anyway"}</button>
            <button type="button" onClick={cancel} disabled={isBusy}>Keep it</button>
          </div>
        </div>
      ) : (
        <button className="quiet-button" onClick={undo} disabled={isBusy} aria-label={`Undo the import of ${fileName}`}>
          {isBusy ? "Removing..." : "Undo this import"}
        </button>
      )}
    </div>
  );
}
