"use client";

import Link from "next/link";
import { useState } from "react";
import type { SavedRate } from "./commission";
import { rateInWords } from "./commission-words";
import { RateEditor } from "./rate-editor";

type PolicyCommissionProps = {
  policyId: string;
  insurerName: string;
  /** The one that counts for this policy, whatever it was saved for. */
  rate?: SavedRate;
};

export function PolicyCommission({ policyId, insurerName, rate }: PolicyCommissionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const isOwn = rate?.policy_id === policyId;
  return (
    <section aria-labelledby="commission">
      <div className="section-heading">
        <h2 id="commission">Commission</h2>
        {!isOpen && <button className="button button-secondary" onClick={() => setIsOpen(true)}>{isOwn ? "Change the rate" : "Use another rate here"}</button>}
      </div>
      <p className="section-line">
        {rate ? `${rateInWords(rate)}. ` : `There is no rate for ${insurerName}. `}
        {rate && (isOwn ? "Only for this policy. " : `As for ${insurerName}. `)}
        <Link href="/commission/rates">All rates</Link>
      </p>
      {isOpen && <RateEditor what={{ policy_id: policyId }} rate={rate} onDone={() => setIsOpen(false)} />}
    </section>
  );
}
