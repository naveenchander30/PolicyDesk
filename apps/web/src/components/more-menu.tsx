"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";

/** A button that opens a short list of links and buttons. It closes with Escape, or when anything else is used. */
export function MoreMenu({ activeClass, children }: { /** Marks the button when the open page is in the list. */ activeClass?: string; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const pathname = usePathname();
  const listId = useId();
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // A link in the list was followed.
  if (isOpen && openedOn !== pathname) setIsOpen(false);

  useEffect(() => {
    if (!isOpen) return;
    // Safari does not move the focus to a button that is clicked, so watching the focus is not enough.
    function closeOutside(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setIsOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [isOpen]);

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || !isOpen) return;
    setIsOpen(false);
    button.current?.focus();
  }

  function handleBlur(event: FocusEvent) {
    if (event.relatedTarget && !container.current?.contains(event.relatedTarget)) setIsOpen(false);
  }

  return (
    <div className="more" ref={container} onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        ref={button}
        className={activeClass}
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => {
          setIsOpen(!isOpen);
          setOpenedOn(pathname);
        }}
      >
        More
      </button>
      <div id={listId} className="more-list" hidden={!isOpen}>
        {children}
      </div>
    </div>
  );
}
