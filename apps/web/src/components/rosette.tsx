"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { rosette, type PolicyFacts, type Stroke } from "@policydesk/shared/rosette";

type RosetteProps = {
  facts: PolicyFacts;
  typeName: string;
  /** Width and height in pixels. */
  size: number;
  /** Lets the lines draw themselves once, when the drawing appears because somebody opened it. */
  draws?: boolean;
};

const isSame = (a: PolicyFacts, b: PolicyFacts) =>
  a.years === b.years && a.ring === b.ring && a.daysLate === b.daysLate;

/**
 * The drawing of one policy. It has no text of its own, so what it says always has to be written next to it. When the
 * open premium gets paid while it is on screen, its ring closes in place and a new year is drawn.
 */
export function Rosette({ facts, typeName, size, draws = false }: RosetteProps) {
  const [shown, setShown] = useState(facts);
  const [before, setBefore] = useState<PolicyFacts | null>(null);

  if (!isSame(shown, facts)) {
    const isJustPaid = facts.ring === "paid" && (shown.ring === "late" || shown.ring === "upcoming");
    setBefore(isJustPaid ? shown : null);
    setShown(facts);
  }

  const { viewBox, strokes } = useMemo(() => rosette(facts, typeName, size), [facts, typeName, size]);
  const openRing = useMemo(() => before && rosette(before, typeName, size), [before, typeName, size]);

  function animation(stroke: Stroke, i: number): { className?: string; style?: CSSProperties } {
    if (openRing && stroke.part === "ring" && !stroke.detail) {
      const color = openRing.strokes.at(-1)!.color;
      return { className: "closes", style: { "--gap": openRing.gap, "--was": `var(--${color})` } as CSSProperties };
    }
    const isNewYear = before && stroke.year && stroke.year > before.years;
    // However many years there are, the last line starts within half a second.
    if (isNewYear || (draws && !before)) {
      return { className: "draws", style: { animationDelay: `${Math.round((i / strokes.length) * 500)}ms` } };
    }
    return {};
  }

  return (
    <svg className="rosette" viewBox={viewBox} width={size} height={size} aria-hidden="true">
      {strokes.map((stroke, i) => (
        <path
          key={stroke.part === "ring" ? (stroke.detail ?? "ring") : i}
          d={stroke.d}
          stroke={`var(--${stroke.color})`}
          strokeWidth={stroke.width.toFixed(2)}
          {...(stroke.isDashed ? { strokeDasharray: "2 9" } : { pathLength: 1, ...animation(stroke, i) })}
        />
      ))}
    </svg>
  );
}
