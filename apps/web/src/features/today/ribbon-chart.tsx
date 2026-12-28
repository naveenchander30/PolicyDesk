"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { formatRupees } from "@policydesk/shared/money";
import { olderThan, ribbon, type DayTotal, type RibbonDays } from "@policydesk/shared/ribbon";

// A narrow screen shows only two weeks to each side.
const NARROW_DAYS = 14;

// Stays set while the agent moves between pages, so the ribbon draws itself once and not on every visit.
let hasDrawn = false;

type RibbonChartProps = {
  days: DayTotal[];
  range: RibbonDays;
  today: string;
  /** The same in words, for people who cannot see it. */
  words: string;
};

export function RibbonChart({ days, range, today, words }: RibbonChartProps) {
  const [draws] = useState(!hasDrawn);
  useEffect(() => {
    hasDrawn = true;
  }, []);

  const drawing = useMemo(() => ribbon(days, range, today), [days, range, today]);
  const narrowFrom = Math.max(range.from, -NARROW_DAYS);
  const older = olderThan(days, range, today);
  const olderNarrow = olderThan(days, { from: narrowFrom }, today);

  const length = range.to - range.from;
  const narrowLength = NARROW_DAYS - narrowFrom;
  const crop = {
    "--narrow-width": `${(length / narrowLength) * 100}%`,
    "--narrow-start": `${((range.from - narrowFrom) / narrowLength) * 100}%`
  } as CSSProperties;

  return (
    <div className="ribbon" role="img" aria-label={words}>
      <div className={draws ? "ribbon-days unrolls" : "ribbon-days"} style={crop}>
        <svg viewBox={`0 0 ${drawing.width} ${drawing.height}`} preserveAspectRatio="none">
          <path className={drawing.hasLate ? "is-late" : "is-clear"} d={drawing.late} />
          <path d={drawing.upcoming} />
        </svg>
        <span className="ribbon-today" style={{ left: `${drawing.today * 100}%` }}>today</span>
        {drawing.labels.map(({ day, text, at, isLate, needsRoom }) => (
          <span
            key={day}
            className={`ribbon-label${isLate ? " is-late" : ""}${needsRoom ? " needs-room" : ""}`}
            style={{ left: `${at * 100}%` }}
          >
            {text}
          </span>
        ))}
      </div>
      {older > 0 && <span className="ribbon-older is-wide">{formatRupees(older)} older</span>}
      {olderNarrow > 0 && <span className="ribbon-older is-narrow">{formatRupees(olderNarrow)} older</span>}
    </div>
  );
}
