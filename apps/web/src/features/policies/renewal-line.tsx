import Link from "next/link";
import { formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchOpenRenewals } from "./renewals";

/** One line on Today about policies that end. Nothing at all when none does. */
export async function RenewalLine({ today }: { today: string }) {
  const renewals = await fetchOpenRenewals(await createServerSupabaseClient(), { today }).catch((error: unknown) => errorMessage(error));

  if (typeof renewals === "string") {
    return (
      <div className="reminder-line">
        <p className="is-late" role="alert">Could not look for policies that end. {renewals}</p>
        <a href="/today" className="button button-secondary">Try again</a>
      </div>
    );
  }
  if (renewals.length === 0) return null;

  const ended = renewals.filter(({ expires_on }) => expires_on < today).length;
  const next = renewals.find(({ expires_on }) => expires_on >= today);
  const ending = renewals.length - ended;
  return (
    <div className="reminder-line">
      <p>
        {next && <><b>{ending === 1 ? "1 policy ends" : `${ending} policies end`} soon,</b> {ending > 1 && "the next "}on {formatDate(next.expires_on)}. </>}
        {ended > 0 && <>{ended === 1 ? "1 ended" : `${ended} ended`} without a renewal.</>}
      </p>
      <Link href="/policies?view=ending" className="button button-secondary">See renewals</Link>
    </div>
  );
}
