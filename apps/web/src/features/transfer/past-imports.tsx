"use client";

import { useState } from "react";
import { formatDate } from "@policydesk/shared/dates";
import { ImportPayments } from "./import-payments";
import { addedInWords } from "./import-words";
import type { PastImport } from "./import.server";
import { UndoImport } from "./undo-import";

/** What was imported before, with a way back and with the step that creates the payments, which can be done later. */
export function PastImports({ imports }: { imports: PastImport[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (imports.length === 0) return null;
  return (
    <section>
      <h2>Earlier imports</h2>
      <ul className="row-list">
        {imports.map(({ id, file_name, added, created_at, undone_at, withoutPayments }) => (
          <li key={id}>
            <i>{formatDate(created_at)}</i>
            <div>
              <b>{file_name}</b>
              <span>{undone_at ? `Undone on ${formatDate(undone_at)}` : addedInWords(added)}</span>
              {!undone_at && withoutPayments > 0 && (
                <p>{withoutPayments === 1 ? "1 policy has" : `${withoutPayments.toLocaleString("en-IN")} policies have`} no payments yet.</p>
              )}
            </div>
            {/* It stays open when the last of them has its payments, so that the result can be read. */}
            {!undone_at && (withoutPayments > 0 || open === id) && (
              <button className="quiet-button" aria-expanded={open === id} aria-label={`Payments for the policies of ${file_name}`} onClick={() => setOpen(open === id ? null : id)}>
                {open === id ? "Close" : "Payments for these policies"}
              </button>
            )}
            {!undone_at && <UndoImport id={id} fileName={file_name} />}
          </li>
        ))}
      </ul>
      {/* Below the list, because it has a list of its own. */}
      {open && <ImportPayments key={open} importId={open} />}
    </section>
  );
}
