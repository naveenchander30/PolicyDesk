"use client";

import { type ReactNode, useState } from "react";

type SettingProps = {
  title: string;
  /** How things stand, in a few words. */
  state: ReactNode;
  /** Whether it needs the agent, so that it is open from the start. After that only the agent opens and closes it. */
  needsAttention?: boolean;
  children: ReactNode;
};

/** One line of the settings, which opens. */
export function Setting({ title, state, needsAttention = false, children }: SettingProps) {
  const [isOpen, setIsOpen] = useState(needsAttention);
  return (
    <details className="setting" open={isOpen} onToggle={(event) => setIsOpen(event.currentTarget.open)}>
      <summary>
        <h2>{title}</h2>
        <span>{state}</span>
      </summary>
      <div className="setting-body">{children}</div>
    </details>
  );
}
