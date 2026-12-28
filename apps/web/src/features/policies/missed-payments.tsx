"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { useToast } from "@/components/toast-context";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { missedInWords } from "./instalment-words";
import { addMissedInstalments, type InstalmentPreview } from "./instalments";

/** Payments of a pause that were not asked for. They can still be added, also long after the policy goes on. */
export function MissedPayments({ policyId, missed }: { policyId: string; missed: InstalmentPreview["missed"] }) {
  const router = useRouter();
  const { addToast } = useToast();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (missed.length === 0) return null;

  async function add() {
    setIsBusy(true);
    setError(null);
    try {
      const added = await addMissedInstalments(createBrowserSupabaseClient(), policyId);
      addToast(added === 1 ? "Added 1 payment." : `Added ${added} payments.`, "success");
      router.refresh();
    } catch (reason) {
      setError(errorMessage(reason));
    }
    setIsBusy(false);
  }

  return (
    <div className="section-line">
      {error && <p className="field-error" role="alert">Nothing was added. {error}</p>}
      <p>
        {missedInWords(missed)}{" "}
        <button className="quiet-button" onClick={add} disabled={isBusy}>{isBusy ? "Adding..." : missed.length === 1 ? "Add it" : "Add them"}</button>
      </p>
    </div>
  );
}
