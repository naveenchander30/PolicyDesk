import { LOGO } from "@policydesk/shared/logo";

/** The logo and the name. */
export function Brand() {
  return (
    <>
      <svg className="brand-mark" viewBox="-100 -100 200 200" aria-hidden="true">
        <path d={LOGO} />
      </svg>
      PolicyDesk
    </>
  );
}
