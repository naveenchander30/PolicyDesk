"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import { renewalText } from "@policydesk/shared/renewal";
import { useToast } from "@/components/toast-context";
import { OwnMessageButton } from "@/features/messages/own-message-button";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { closeRenewal, type OpenRenewal, reopenRenewal } from "./renewals";

/** Policies that end soon or ended lately, with the three things that can happen to each. */
export function RenewalList({ renewals, today }: { renewals: OpenRenewal[]; today: string }) {
  if (renewals.length === 0) {
    return <div className="empty-state"><p>No policy ends in the next 45 days.</p></div>;
  }
  return (
    <div className="table-wrap">
      <table className="rows with-many-actions">
        <thead>
          <tr>
            <th>Client</th>
            <th>Policy</th>
            <th>Ends</th>
            <th className="amount">Premium</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {renewals.map((renewal) => <RenewalRow key={renewal.policy_id} renewal={renewal} today={today} />)}
        </tbody>
      </table>
    </div>
  );
}

function RenewalRow({ renewal, today }: { renewal: OpenRenewal; today: string }) {
  const router = useRouter();
  const { addToast } = useToast();
  const [isBusy, setIsBusy] = useState(false);
  const { policy_id, client_id, client_name, client_phone, insurance_type, policy_number, expires_on, premium_amount } = renewal;
  const what = [insurance_type, policy_number].filter(Boolean).join(" ");
  const hasEnded = expires_on < today;
  const when = `${hasEnded ? "Ended" : expires_on === today ? "Ends today," : "Ends"} ${formatDate(expires_on)}`;

  async function run(work: typeof closeRenewal, done: () => void) {
    setIsBusy(true);
    try {
      await work(createBrowserSupabaseClient(), renewal);
      done();
    } catch (error) {
      addToast(errorMessage(error), "error");
    }
    setIsBusy(false);
    router.refresh();
  }

  const close = () =>
    run(closeRenewal, () =>
      addToast(`${client_name} does not renew ${what}.`, "success", {
        label: "Undo",
        onClick: () => run(reopenRenewal, () => addToast(`${what} of ${client_name} is on the list again.`, "success"))
      })
    );

  return (
    <tr>
      <td className="row-name long-text">
        <Link href={`/policies/${policy_id}`}>{client_name}</Link>
      </td>
      <td className="is-wide long-text">{what}</td>
      <td className="row-note">
        <i className={hasEnded ? "is-late" : undefined}><span className="is-narrow">{what}, </span>{when}</i>
      </td>
      <td className="row-amount amount">{formatRupees(premium_amount)}</td>
      <td className="actions">
        <Link href={`/policies/${policy_id}/renew`} aria-label={`Renew ${what} of ${client_name}`}>Renew</Link>
        <OwnMessageButton client={{ id: client_id, name: client_name, phone: client_phone }} payments={[]} text={renewalText(renewal, today)} isShort />
        <button className="quiet-button" onClick={close} disabled={isBusy} aria-label={`${client_name} does not renew ${what}`}>Not renewing</button>
      </td>
    </tr>
  );
}
