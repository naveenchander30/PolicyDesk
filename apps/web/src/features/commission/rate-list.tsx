"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { Field } from "@/components/field";
import type { InsuranceType } from "@/features/insurance-types/insurance-type.types";
import { insertOnce } from "@/lib/insert-once";
import { newId } from "@/lib/new-id";
import type { Insurer, SavedRate } from "./commission";
import { rateInWords } from "./commission-words";
import { RateEditor } from "./rate-editor";

type RateListProps = { insurers: Insurer[]; rates: SavedRate[]; types: InsuranceType[] };

/** Every insurer with its rates, and with exceptions for some types of insurance. */
export function RateList({ insurers, rates, types }: RateListProps) {
  return (
    <>
      <NewInsurer insurers={insurers} />
      {insurers.map((insurer) => (
        <InsurerRates key={insurer.id} insurer={insurer} rates={rates.filter(({ insurer_id }) => insurer_id === insurer.id)} types={types} />
      ))}
    </>
  );
}

function NewInsurer({ insurers }: { insurers: Insurer[] }) {
  const router = useRouter();
  const [id, setId] = useState(newId);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const wanted = name.trim();
    if (!wanted) return setError("Enter the name of the insurer.");
    if (insurers.some((other) => other.name.toLowerCase() === wanted.toLowerCase())) return setError(`${wanted} is in the list already.`);
    setIsSaving(true);
    setError(null);
    try {
      await insertOnce("insurers", { id, name: wanted });
      setId(newId());
      setName("");
      router.refresh();
    } catch (error) {
      setError(errorMessage(error));
    }
    setIsSaving(false);
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate className="one-line-form">
      <Field label="New insurer" error={error}>
        {(ids) => <input {...ids} type="text" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} disabled={isSaving} />}
      </Field>
      <button type="submit" className="button button-secondary" disabled={isSaving}>{isSaving ? "Adding..." : "Add insurer"}</button>
    </form>
  );
}

function InsurerRates({ insurer, rates, types }: { insurer: Insurer; rates: SavedRate[]; types: InsuranceType[] }) {
  // The type that is being changed, or "" for the rate of everything else.
  const [open, setOpen] = useState<string | null>(null);
  const [isChoosing, setIsChoosing] = useState(false);
  const general = rates.find(({ insurance_type_id }) => insurance_type_id === null);
  const exceptions = types.flatMap((type) => {
    const rate = rates.find(({ insurance_type_id }) => insurance_type_id === type.id);
    return rate || open === type.id ? [{ type, rate }] : [];
  });
  const others = types.filter(({ id }) => !exceptions.some(({ type }) => type.id === id));

  const line = (key: string, label: string, rate: SavedRate | undefined) => (
    <li key={key}>
      <b>{label}</b>
      <i>{rate ? rateInWords(rate) : "No rate yet"}</i>
      {open !== key && (
        <button className="quiet-button" onClick={() => setOpen(key)} aria-label={`${rate ? "Change" : "Enter"} the rate of ${insurer.name}, ${label.toLowerCase()}`}>
          {rate ? "Change" : "Enter the rate"}
        </button>
      )}
      {open === key && (
        <RateEditor what={{ insurer_id: insurer.id, insurance_type_id: key || null }} rate={rate ?? general} onDone={() => setOpen(null)} />
      )}
    </li>
  );

  return (
    <section aria-labelledby={`insurer-${insurer.id}`}>
      <div className="section-heading">
        <h2 id={`insurer-${insurer.id}`}>{insurer.name}</h2>
        {others.length > 0 && !isChoosing && (
          <button className="quiet-button" onClick={() => setIsChoosing(true)} aria-label={`Another rate of ${insurer.name} for one type`}>Another rate for one type</button>
        )}
        {isChoosing && (
          <select
            autoFocus
            aria-label={`Type of insurance with another rate of ${insurer.name}`}
            value=""
            onChange={(event) => { setOpen(event.target.value); setIsChoosing(false); }}
          >
            <option value="" disabled>Which type?</option>
            {others.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
      </div>
      <ul className="document-list">
        {line("", exceptions.length > 0 ? "Everything else" : "All insurance", general)}
        {exceptions.map(({ type, rate }) => line(type.id, type.name, rate))}
      </ul>
    </section>
  );
}
