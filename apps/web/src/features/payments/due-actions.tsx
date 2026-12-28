"use client";

import { useId, useRef, useState } from "react";

/** Print the list, or take it along as text. */
export function DueActions({ texts }: { texts: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [copied, setCopied] = useState<number | null>(null);
  const [problem, setProblem] = useState(false);

  async function copy(index: number) {
    try {
      await navigator.clipboard.writeText(texts[index]);
      setCopied(index);
      setProblem(false);
    } catch {
      // Some browsers refuse. The text is on screen and can be selected.
      setProblem(true);
    }
  }

  return (
    <div className="list-actions">
      <button className="button button-secondary" onClick={() => window.print()}>Print</button>
      <button className="button button-secondary" onClick={() => { setCopied(null); setProblem(false); dialog.current!.showModal(); }}>
        Send the list to myself
      </button>

      <dialog ref={dialog} aria-labelledby={titleId}>
        <h2 id={titleId}>Send the list to myself</h2>
        <p>In WhatsApp, choose the chat with yourself. The list holds names and phone numbers of your clients.</p>
        {problem && <p className="field-error" role="alert">Copying did not work. Select the text and copy it yourself.</p>}
        {texts.map((text, i) => (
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
