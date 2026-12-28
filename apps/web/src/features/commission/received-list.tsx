"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { checkCommissionReceived, type CommissionReceived } from "@policydesk/shared/commission";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { formatRupees, parseRupees } from "@policydesk/shared/money";
import { Field } from "@/components/field";
import { useToast } from "@/components/toast-context";
import { insertOnce } from "@/lib/insert-once";
import { newId } from "@/lib/new-id";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import type { Insurer, ReceivedEntry } from "./commission";
import { monthText } from "./commission-words";

type ReceivedListProps = {
  entries: ReceivedEntry[];
  insurers: Insurer[];
  /** The first days of the months to choose from. */
  months: string[];
};

const rowOf = ({ id, insurer_id, received_on, for_month, amount, tds, notes }: ReceivedEntry) => ({
  id, insurer_id, received_on, for_month, amount, tds, notes
});

/** What the insurers paid, as the agent enters it. */
export function ReceivedList({ entries, insurers, months }: ReceivedListProps) {
  const router = useRouter();
  const { addToast } = useToast();
  const [open, setOpen] = useState<ReceivedEntry | "new" | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const words = (entry: ReceivedEntry) => `${formatRupees(entry.amount)} from ${entry.insurers.name} for ${monthText(entry.for_month!)}`;

  async function run(work: () => Promise<void>) {
    setIsBusy(true);
    try {
      await work();
      router.refresh();
    } catch (error) {
      addToast(errorMessage(error), "error");
    }
    setIsBusy(false);
  }

  const remove = (entry: ReceivedEntry) =>
    run(async () => {
      const { error } = await createBrowserSupabaseClient().from("commission_received").delete().eq("id", entry.id);
      if (error) throw error;
      addToast(`Deleted ${words(entry)}.`, "success", {
        label: "Undo",
        onClick: () => run(async () => {
          await insertOnce("commission_received", rowOf(entry));
          addToast(`${words(entry)} is back.`, "success");
        })
      });
    });

  return (
    <section aria-labelledby="received">
      <div className="section-heading">
        <h2 id="received">What came in</h2>
        {open !== "new" && <button className="button button-secondary" onClick={() => setOpen("new")}>Add what came in</button>}
      </div>
      {open && (
        <ReceivedForm
          key={open === "new" ? "new" : open.id}
          entry={open === "new" ? undefined : open}
          insurers={insurers}
          months={months}
          onDone={() => setOpen(null)}
        />
      )}
      {entries.length === 0 && !open && <p className="quiet section-line">Nothing is entered for these months.</p>}
      {entries.length > 0 && (
        <div className="table-wrap">
          <table className="rows with-many-actions">
            <thead>
              <tr>
                <th>Insurer</th>
                <th>For</th>
                <th>Came in</th>
                <th className="amount">Before TDS</th>
                <th className="amount">TDS</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="row-name long-text">{entry.insurers.name}{entry.notes && <i>{entry.notes}</i>}</td>
                  <td className="row-note">{monthText(entry.for_month!)}<span className="is-narrow">, came {formatDate(entry.received_on)}</span></td>
                  <td className="is-wide">{formatDate(entry.received_on)}</td>
                  <td className="row-amount amount">{formatRupees(entry.amount)}</td>
                  <td className="is-wide amount">{formatRupees(entry.tds)}</td>
                  <td className="actions">
                    <button className="quiet-button" onClick={() => setOpen(entry)} aria-label={`Edit ${words(entry)}`}>Edit</button>
                    <button className="quiet-button" onClick={() => remove(entry)} disabled={isBusy} aria-label={`Delete ${words(entry)}`}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

type ReceivedFormProps = Omit<ReceivedListProps, "entries"> & { entry?: ReceivedEntry; onDone: () => void };

/** An insurer can take commission back, so a minus is possible here and nowhere else. */
function parseAmount(text: string): number | null {
  const [, minus, rest] = /^\s*([-−]?)(.*)$/.exec(text)!;
  const amount = parseRupees(rest);
  return amount !== null && minus ? -amount : amount;
}

function ReceivedForm({ entry, insurers, months, onDone }: ReceivedFormProps) {
  const router = useRouter();
  const { addToast } = useToast();
  const [id] = useState(() => entry?.id ?? newId());
  const [facts, setFacts] = useState({
    insurer_id: entry?.insurer_id ?? (insurers.length === 1 ? insurers[0].id : ""),
    // Insurers mostly pay for the month before.
    for_month: entry?.for_month ?? months[1],
    received_on: entry?.received_on ?? dayInIndia(),
    amount: entry?.amount?.toString() ?? "",
    tds: entry?.tds?.toString() ?? "",
    notes: entry?.notes ?? ""
  });
  const [problems, setProblems] = useState<Partial<Record<keyof CommissionReceived, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const set = (name: keyof typeof facts) => (event: { target: { value: string } }) => setFacts((before) => ({ ...before, [name]: event.target.value }));
  const amount = parseAmount(facts.amount);
  const isNoTds = /^\s*0*\s*$/.test(facts.tds);
  const tds = isNoTds ? 0 : parseRupees(facts.tds);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const values = { insurer_id: facts.insurer_id || null, for_month: facts.for_month || null, received_on: facts.received_on || null, amount, tds };
    const found = checkCommissionReceived(values);
    setProblems(found);
    if (Object.keys(found).length > 0) return;

    setIsSaving(true);
    setError(null);
    try {
      const row = { ...values, notes: facts.notes.trim() || null };
      if (entry) {
        const { data, error } = await createBrowserSupabaseClient().from("commission_received").update(row).eq("id", id).select("id");
        if (error) throw error;
        if (data.length === 0) throw new Error("This entry was deleted in the meantime.");
      } else {
        await insertOnce("commission_received", { id, ...row });
      }
      addToast("Saved.", "success");
      router.refresh();
      onDone();
    } catch (error) {
      setError(errorMessage(error));
      setIsSaving(false);
    }
  }

  // A month that is older than the choices stays possible for the entry that has it.
  const choices = months.includes(facts.for_month) ? months : [...months, facts.for_month];

  return (
    <form method="post" onSubmit={handleSubmit} noValidate className="section-line">
      <h3>{entry ? "Correct what came in" : "Add what came in"}</h3>
      <div className="field-pair">
        <Field label="Insurer" error={problems.insurer_id}>
          {(ids) => (
            <select {...ids} value={facts.insurer_id} onChange={set("insurer_id")} disabled={isSaving}>
              <option value="">Choose...</option>
              {insurers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Month it was paid for" error={problems.for_month}>
          {(ids) => (
            <select {...ids} value={facts.for_month} onChange={set("for_month")} disabled={isSaving}>
              {choices.map((month) => <option key={month} value={month}>{monthText(month)}</option>)}
            </select>
          )}
        </Field>
        <Field label="Day it came in" error={problems.received_on}>
          {(ids) => <input {...ids} type="date" value={facts.received_on} onChange={set("received_on")} disabled={isSaving} />}
        </Field>
        <Field label="Commission before TDS (₹)" error={problems.amount} hint={amount === null ? undefined : formatRupees(amount)}>
          {(ids) => <input {...ids} type="text" inputMode="text" autoComplete="off" value={facts.amount} onChange={set("amount")} disabled={isSaving} />}
        </Field>
        <Field label="TDS (₹)" error={problems.tds} hint="What was held back as tax. Empty when there was none.">
          {(ids) => <input {...ids} type="text" inputMode="decimal" autoComplete="off" value={facts.tds} onChange={set("tds")} disabled={isSaving} />}
        </Field>
        <Field label="Notes">
          {(ids) => <input {...ids} type="text" autoComplete="off" value={facts.notes} onChange={set("notes")} disabled={isSaving} />}
        </Field>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving..." : "Save"}</button>
        <button type="button" onClick={onDone} disabled={isSaving}>Cancel</button>
      </div>
    </form>
  );
}
