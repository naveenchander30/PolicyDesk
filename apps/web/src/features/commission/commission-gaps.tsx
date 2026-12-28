"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { commissionGapText } from "@policydesk/shared/commission";
import { formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import { useToast } from "@/components/toast-context";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { applyRates, type CommissionGap } from "./commission";

const MOST_ROWS = 50;

/** Without these premiums the expected commission looks complete and is not. */
export function CommissionGaps({ gaps }: { gaps: CommissionGap[] }) {
  const router = useRouter();
  const { addToast } = useToast();
  const [isBusy, setIsBusy] = useState(false);
  if (gaps.length === 0) return null;

  const outdated = gaps.filter(({ missing }) => missing === "outdated");

  async function update() {
    setIsBusy(true);
    try {
      const since = outdated.map(({ paid_on }) => paid_on).sort()[0];
      const count = await applyRates(createBrowserSupabaseClient(), since);
      addToast(count === 1 ? "Noted the commission of 1 premium." : `Noted the commission of ${count.toLocaleString("en-IN")} premiums.`, "success");
      router.refresh();
    } catch (error) {
      addToast(errorMessage(error), "error");
    }
    setIsBusy(false);
  }

  return (
    <div className="notice commission-gaps">
      <p>
        The commission of {gaps.length === 1 ? "1 paid premium" : `${gaps.length.toLocaleString("en-IN")} paid premiums`} is not known, so the expected
        amount is too low.
      </p>
      {outdated.length > 0 && (
        <button className="button button-secondary" onClick={update} disabled={isBusy}>
          {isBusy ? "Updating..." : `Update ${outdated.length === 1 ? "1 premium" : `${outdated.length.toLocaleString("en-IN")} premiums`} that ${outdated.length === 1 ? "has" : "have"} a rate now`}
        </button>
      )}
      <details className="fold">
        <summary>What is missing</summary>
        <ul className="document-list">
          {gaps.slice(0, MOST_ROWS).map((gap) => (
            <li key={gap.payment_id}>
              <Link href={`/policies/${gap.policy_id}`}>{gap.client_name}</Link>
              <i>{[gap.insurance_type, gap.policy_number].filter(Boolean).join(" ")}, {formatRupees(gap.amount_paid)} paid {formatDate(gap.paid_on)}</i>
              <p>{commissionGapText(gap.missing)}</p>
            </li>
          ))}
        </ul>
        {gaps.length > MOST_ROWS && <p className="quiet">The first {MOST_ROWS} of {gaps.length.toLocaleString("en-IN")}.</p>}
      </details>
    </div>
  );
}
