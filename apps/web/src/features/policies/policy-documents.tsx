"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import Link from "next/link";
import { formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { TEXTS } from "@policydesk/shared/texts";
import { useToast } from "@/components/toast-context";
import { answerOf } from "@/lib/api";
import { newId } from "@/lib/new-id";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { type PolicyFile, uploadPolicyFile } from "./policy-files";

type Upload = { id: string; file: File; problem?: string; isPolicyGone?: boolean };

const pathOf = (id: string) => `/api/policies/files/${id}`;

function sizeText(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The PDFs of a policy, to have them at hand when a client asks. */
export function PolicyDocuments({ policyId, files }: { policyId: string; files: PolicyFile[] }) {
  const router = useRouter();
  const { addToast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [upload, setUpload] = useState<Upload | null>(null);

  async function send({ id, file }: Upload) {
    setUpload({ id, file });
    try {
      const supabase = createBrowserSupabaseClient();
      const { data } = await supabase.auth.getClaims();
      if (!data) throw new Error("Please log in again.");
      await uploadPolicyFile(supabase, data.claims.sub, id, policyId, file);
      // Only the server's look at what arrived makes it a document.
      const { status, error } = await answerOf(pathOf(id), "POST");
      if (error) throw new Error(status === 404 ? TEXTS.file.policyGone : error);
      addToast(`Saved ${file.name}.`, "success");
      setUpload(null);
      router.refresh();
    } catch (error) {
      const problem = errorMessage(error);
      setUpload({ id, file, problem, isPolicyGone: problem === TEXTS.file.policyGone });
    }
  }

  const isSending = upload !== null && !upload.problem;

  return (
    <section aria-labelledby="documents">
      <div className="section-heading">
        <h2 id="documents">Documents</h2>
        <button className="button button-secondary" onClick={() => input.current!.click()} disabled={isSending}>
          {isSending ? "Uploading..." : "Add a PDF"}
        </button>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          aria-label="PDF of the policy"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            // The same file can be chosen again after a problem.
            event.target.value = "";
            if (file) send({ id: newId(), file });
          }}
        />
      </div>

      <div role="status">{isSending && <p className="quiet section-line">Uploading {upload.file.name}...</p>}</div>
      {upload?.problem && (
        <div className="section-line">
          <p className="field-error" role="alert">{upload.file.name} was not saved. {upload.problem}</p>
          {upload.isPolicyGone
            ? <Link className="button button-secondary" href="/clients">See the clients</Link>
            : <button className="button button-secondary" onClick={() => send(upload)}>Try again</button>}
        </div>
      )}

      {files.length === 0 && !upload && (
        <p className="quiet section-line">No documents. Add the PDF of the policy to have it at hand.</p>
      )}
      <ul className="document-list">
        {files.map((file) => <DocumentRow key={file.id} file={file} />)}
      </ul>
    </section>
  );
}

function DocumentRow({ file }: { file: PolicyFile }) {
  const router = useRouter();
  const { addToast } = useToast();
  const [step, setStep] = useState<"idle" | "asking" | "deleting">("idle");

  async function remove() {
    setStep("deleting");
    const { status, error } = await answerOf(pathOf(file.id), "DELETE");
    // Already gone is what was asked for.
    if (error && status !== 404) {
      addToast(`${file.file_name} was not deleted. ${error}`, "error");
      return setStep("idle");
    }
    addToast(`Deleted ${file.file_name}.`, "success");
    router.refresh();
  }

  return (
    <li>
      <a href={pathOf(file.id)}>{file.file_name}</a>
      <i>{sizeText(file.size)}, added {formatDate(file.created_at)}</i>
      {step === "idle" ? (
        <button className="quiet-button" onClick={() => setStep("asking")} aria-label={`Delete ${file.file_name}`}>Delete</button>
      ) : (
        <div className="confirm" role="group" aria-label={`Delete ${file.file_name}`}>
          <p>Delete {file.file_name}? This cannot be undone.</p>
          <div className="form-actions">
            <button type="submit" onClick={remove} disabled={step === "deleting"}>{step === "deleting" ? "Deleting..." : "Delete it"}</button>
            <button type="button" onClick={() => setStep("idle")} disabled={step === "deleting"} autoFocus>Keep it</button>
          </div>
        </div>
      )}
    </li>
  );
}
