import Link from "next/link";
import { type Grace, graceText } from "@policydesk/shared/grace";
import { TEXTS } from "@policydesk/shared/texts";

type GraceNoteProps = {
  policyId: string;
  grace: Grace;
  /** Leaves out the rules behind it, where they are already on the page. */
  isShort?: boolean;
};

/** How much time is left to pay late, always as a guide, with a way to enter what the policy document says. */
export function GraceNote({ policyId, grace, isShort }: GraceNoteProps) {
  const text = graceText(grace);
  if (!text) return null;
  return (
    <div className="grace-note">
      <p className={grace.state === "over" ? "is-late" : undefined}><b>{text}</b></p>
      {!isShort && (
        <p>
          {TEXTS.grace.help} <Link href={`/policies/${policyId}/edit`}>Change the days for this policy</Link>
        </p>
      )}
    </div>
  );
}
