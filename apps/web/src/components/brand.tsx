import { LOGO_RINGS } from "@policydesk/shared/rosette";

/** The mark and the name. The mark is one of the drawings that stand for policies everywhere else. */
export function Brand() {
  return (
    <>
      <svg className="brand-mark" viewBox="-100 -100 200 200" aria-hidden="true">
        {LOGO_RINGS.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
      PolicyDesk
    </>
  );
}
