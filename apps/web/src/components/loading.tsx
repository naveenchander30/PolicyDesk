import { LOADING_RINGS } from "@policydesk/shared/rosette";

export function Loading() {
  return (
    <p role="status" className="loading">
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        {LOADING_RINGS.map((d) => (
          <path key={d} d={d} pathLength={1} />
        ))}
      </svg>
      Loading...
    </p>
  );
}
