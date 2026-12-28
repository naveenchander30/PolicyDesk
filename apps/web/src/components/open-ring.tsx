import { rosette } from "@policydesk/shared/rosette";

// A policy without any history, with a ring that is not closed: something is missing here.
const drawing = rosette({ years: 0, ring: "upcoming", daysLate: 0 }, "Health", 120);

export function OpenRing() {
  return (
    <svg className="rosette" viewBox={drawing.viewBox} width={120} height={120} aria-hidden="true">
      {drawing.strokes.map(({ d, width }) => (
        <path key={d} d={d} stroke="currentColor" strokeWidth={width} />
      ))}
    </svg>
  );
}
