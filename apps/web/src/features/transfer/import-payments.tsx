"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import { type OnPart, startInstalmentsOfImport } from "@/features/policies/instalments";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { addAsUnpaid, fetchWaitingPolicies, type WaitingPolicy, whyWaiting } from "./import-policies";

type Waiting = { policies: WaitingPolicy[]; total: number };

/**
 * A list of policies says when premiums are due, but holds no payments. This creates them, and asks about the policies
 * where only the agent knows whether the last premium was paid.
 */
export function ImportPayments({ importId }: { importId: string }) {
  const router = useRouter();
  const supabase = createBrowserSupabaseClient();
  const today = dayInIndia();
  const [started, setStarted] = useState(0);
  const [hasCreated, setHasCreated] = useState(false);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  // Counted part by part: when a later part fails, the earlier ones are done all the same.
  const onPart: OnPart = ({ added, done, total }) => {
    setStarted((before) => before + added);
    setProgress(`${done.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")} policies are done.`);
  };

  async function work(step: () => Promise<void>) {
    setIsBusy(true);
    setError(null);
    setProgress(null);
    try {
      await step();
      setWaiting(await fetchWaitingPolicies(supabase, importId));
      router.refresh();
    } catch (reason) {
      setError(errorMessage(reason));
    }
    setIsBusy(false);
  }

  const create = () =>
    work(async () => {
      await startInstalmentsOfImport(supabase, importId, today, onPart);
      setHasCreated(true);
    });
  const add = (policies: WaitingPolicy[]) =>
    work(async () => {
      await addAsUnpaid(supabase, policies.map(({ id }) => id), onPart);
    });

  const late = waiting?.policies.filter((policy) => whyWaiting(policy, today).isLate) ?? [];

  return (
    <section className="import-payments">
      <h2>Payments for these policies</h2>
      <p role="status">{isBusy ? (progress ?? "Creating payments...") : error && progress}</p>
      {!hasCreated ? (
        <>
          <p>PolicyDesk can create each premium 60 days before it is due, from the due date and the frequency in your file. Then they show up on Today.</p>
          {error && <p className="field-error" role="alert">{error}</p>}
          <button className="button" onClick={create} disabled={isBusy}>{isBusy ? "Creating..." : "Create the coming payments"}</button>
        </>
      ) : (
        <>
          <p role="status">
            Payments are created for {started === 1 ? "1 policy" : `${started.toLocaleString("en-IN")} policies`}.
            {waiting && waiting.total > 0 && ` ${waiting.total === 1 ? "1 other needs" : `${waiting.total.toLocaleString("en-IN")} others need`} a look.`}
          </p>
          {error && (
            <p className="field-error" role="alert">
              {error} <button className="quiet-button" onClick={() => work(async () => {})} disabled={isBusy}>Try again</button>
            </p>
          )}
          {late.length > 1 && (
            <p>
              For {late.length} of them the due date has passed.{" "}
              <button className="quiet-button" onClick={() => add(late)} disabled={isBusy}>None of these {late.length} is paid. Add them as late</button>
            </p>
          )}
          {waiting && waiting.policies.length > 0 && (
            <ul className="row-list">
              {waiting.policies.map((policy) => {
                const why = whyWaiting(policy, today);
                return (
                  <li key={policy.id}>
                    <i className={why.isLate ? "is-late" : undefined}>{policy.due_date ? `due ${formatDate(policy.due_date)}` : "no due date"}</i>
                    <div>
                      <b>{policy.clients.name}</b>
                      <span>{[policy.insurance_types.name, policy.policy_number, policy.premium_amount && formatRupees(policy.premium_amount)].filter(Boolean).join(", ")}</span>
                      <p>{why.text}</p>
                    </div>
                    {why.isLate && (
                      <button className="quiet-button" onClick={() => add([policy])} disabled={isBusy} aria-label={`${policy.clients.name} has not paid. Add it as late`}>
                        Not paid
                      </button>
                    )}
                    <Link className="quiet-button" href={`/policies/${policy.id}/edit?payments=create`} aria-label={`Edit the policy of ${policy.clients.name}`}>
                      {why.isLate ? "Paid: set the next date" : "Edit"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {waiting && waiting.total > waiting.policies.length && <p className="more-rows">The first {waiting.policies.length} of {waiting.total.toLocaleString("en-IN")}.</p>}
        </>
      )}
    </section>
  );
}
