import { rosette } from "@policydesk/shared/rosette";

// The ring of a policy without any history, and a part of it is missing.
const drawing = rosette({ years: 0, ring: "paid", daysLate: 0 }, "Health", 120);
const rings = drawing.strokes.filter(({ part }) => part === "ring");

export function OpenRing() {
  return (
    <svg className="rosette" viewBox={drawing.viewBox} width={120} height={120} aria-hidden="true">
      {rings.map(({ d, width }) => (
        <path key={d} d={d} stroke="currentColor" strokeWidth={width} pathLength={1} strokeDasharray="0.78 1" />
      ))}
    </svg>
  );
}
