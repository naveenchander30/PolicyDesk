"use client";

import { useState } from "react";

/** Something to carry over to another page, with a button that copies it. */
export function CopyLine({ label, text }: { label: string; text: string }) {
  const [isCopied, setIsCopied] = useState(false);
  // Without a secure address the browser gives no clipboard, and the text is copied by hand.
  const copy = () => navigator.clipboard?.writeText(text).then(() => setIsCopied(true), () => {});

  return (
    <>
      <dt>{label}</dt>
      <dd className="copy-line">
        <code>{text}</code>
        <button type="button" className="quiet-button" aria-label={`Copy ${label}`} onClick={copy}>{isCopied ? "Copied" : "Copy"}</button>
      </dd>
    </>
  );
}
