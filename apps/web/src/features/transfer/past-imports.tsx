import { formatDate } from "@policydesk/shared/dates";
import { addedInWords } from "./import-words";
import type { PastImport } from "./import.server";
import { UndoImport } from "./undo-import";

export function PastImports({ imports }: { imports: PastImport[] }) {
  if (imports.length === 0) return null;
  return (
    <section>
      <h2>Earlier imports</h2>
      <ul className="row-list">
        {imports.map(({ id, file_name, added, created_at, undone_at }) => (
          <li key={id}>
            <i>{formatDate(created_at)}</i>
            <div>
              <b>{file_name}</b>
              <span>{undone_at ? `Undone on ${formatDate(undone_at)}` : addedInWords(added)}</span>
            </div>
            {!undone_at && <UndoImport id={id} fileName={file_name} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
