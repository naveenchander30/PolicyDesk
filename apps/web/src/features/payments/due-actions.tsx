"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { type DueRange, dueListTexts } from "@policydesk/shared/due-list";
import { errorMessage } from "@policydesk/shared/errors";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { fetchDueList } from "./due-list";

/** Opens the browser's print window for a page that was opened to be printed. */
export function PrintAtOnce() {
  useEffect(() => {
    // Not twice when React runs effects twice, and after the letters are there, which decide where pages end.
    let isCurrent = true;
    void Promise.resolve(document.fonts?.ready).then(() => isCurrent && window.print());
    return () => {
      isCurrent = false;
    };
  }, []);
  return null;
}

type DueActionsProps = {
  range: DueRange;
  withOverdue: boolean;
  /** Where the whole list is, when this page shows only a part of it. */
  printHref?: string;
};

/** Print the list, or take it along as text. */
export function DueActions({ range, withOverdue, printHref }: DueActionsProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [texts, setTexts] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [problem, setProblem] = useState(false);

  // Asked for only now: the page itself would be several times as large with it.
  async function load() {
    setTexts(null);
    setError(null);
    setCopied(null);
    setProblem(false);
    try {
      setTexts(dueListTexts(await fetchDueList(createBrowserSupabaseClient(), range, withOverdue), range, { withOverdue }));
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }

  function open() {
    dialog.current!.showModal();
    void load();
  }

  async function copy(index: number) {
    try {
      await navigator.clipboard.writeText(texts![index]);
      setCopied(index);
      setProblem(false);
    } catch {
      // Some browsers refuse. The text is on screen and can be selected.
      setProblem(true);
    }
  }

  return (
    <div className="list-actions">
      {printHref
        ? <Link className="button button-secondary" href={printHref} prefetch={false}>Print</Link>
        : <button className="button button-secondary" onClick={() => window.print()}>Print</button>}
      <button className="button button-secondary" onClick={open}>
        Send the list to myself
      </button>

      <dialog ref={dialog} aria-labelledby={titleId}>
        <h2 id={titleId}>Send the list to myself</h2>
        <p>In WhatsApp, choose the chat with yourself. The list holds names and phone numbers of your clients.</p>
        {problem && <p className="field-error" role="alert">Copying did not work. Select the text and copy it yourself.</p>}
        {!texts && !error && <p role="status">Loading...</p>}
        {error && (
          <p className="field-error" role="alert">
            {error} <button className="quiet-button" onClick={load}>Try again</button>
          </p>
        )}
        {texts?.map((text, i) => (
          <div key={text} className="due-text">
            <textarea readOnly rows={7} value={text} aria-label={texts.length > 1 ? `Text, part ${i + 1} of ${texts.length}` : "Text"} />
            <div className="panel-actions">
              <button className="button button-secondary" onClick={() => copy(i)}>{copied === i ? "Copied" : "Copy"}</button>
              <a className="button button-secondary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
                Open in WhatsApp
              </a>
            </div>
          </div>
        ))}
        <div className="form-actions">
          <button type="button" onClick={() => dialog.current!.close()}>Close</button>
        </div>
      </dialog>
    </div>
  );
}
