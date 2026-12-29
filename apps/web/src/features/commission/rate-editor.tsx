"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { checkCommissionRate, type CommissionRate } from "@policydesk/shared/commission";
import { dayInIndia, isDay } from "@policydesk/shared/dates";
import type { ChangedMeanwhile } from "@policydesk/shared/safe-save";
import { Field } from "@/components/field";
import { SaveProblem } from "@/components/save-problem";
import { useToast } from "@/components/toast-context";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { applyRates, type RateFor, rateSaver, saveRate, type SavedRate } from "./commission";
import { parsePercent } from "./commission-words";

type RateEditorProps = {
  what: RateFor;
  /** What the fields start with. */
  rate?: SavedRate;
  onDone: () => void;
};

type Texts = { first_year_rate: string; renewal_rate: string; gst_percent: string };
type Scope = "from-now" | "missing" | "replace";

const FIELDS = [
  { name: "first_year_rate", label: "First year %" },
  { name: "renewal_rate", label: "Renewal %" },
  {
    name: "gst_percent",
    label: "GST in your premiums %",
    hint: "0 when you enter premiums without GST, or when there is none on them. No commission is paid on GST."
  }
] as const;

// Earlier than any premium that somebody could have entered.
const EVER = "1900-01-01";

const textsOf = (rate?: Partial<CommissionRate>): Texts => ({
  first_year_rate: rate?.first_year_rate?.toString() ?? "",
  renewal_rate: rate?.renewal_rate?.toString() ?? "",
  gst_percent: rate?.gst_percent?.toString() ?? "0"
});

/** The rates of an insurer or a policy, and afterwards the question what they count for. */
export function RateEditor({ what, rate, onDone }: RateEditorProps) {
  const router = useRouter();
  const { addToast } = useToast();
  const [texts, setTexts] = useState(() => textsOf(rate));
  // The fields can start with the general rate of the insurer, which is not the one that is saved here.
  const [isNew] = useState(() => !rate || Object.entries(what).some(([column, value]) => rate[column as keyof SavedRate] !== value));
  const [saver] = useState(() => rateSaver(isNew ? undefined : rate));
  const [problems, setProblems] = useState<Partial<Record<keyof Texts, string>>>({});
  const [step, setStep] = useState<"rate" | "scope">("rate");
  const [scope, setScope] = useState<Scope>("from-now");
  const [since, setSince] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function run(work: () => Promise<void>) {
    setIsSaving(true);
    setError(null);
    try {
      await work();
    } catch (error) {
      setError(error);
    }
    setIsSaving(false);
  }

  /** Brings what was changed elsewhere into the form. Everything else that was typed stays. */
  function loadChange(change: ChangedMeanwhile<CommissionRate>) {
    saver.load(change);
    const now = textsOf(change.now);
    setTexts((before) => ({ ...before, ...Object.fromEntries(change.fields.map((field) => [field, now[field]])) }));
    setError(null);
  }

  function handleRate(event: FormEvent) {
    event.preventDefault();
    const values = {
      first_year_rate: parsePercent(texts.first_year_rate),
      renewal_rate: parsePercent(texts.renewal_rate),
      gst_percent: parsePercent(texts.gst_percent)
    };
    const found = checkCommissionRate(values);
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    run(async () => {
      await saveRate(createBrowserSupabaseClient(), what, values, { isNew, saver });
      setStep("scope");
      router.refresh();
    });
  }

  function handleScope(event: FormEvent) {
    event.preventDefault();
    if (scope === "from-now") return onDone();
    if (scope === "replace" && (!isDay(since) || since > dayInIndia())) return setError(new Error("Choose a day that is not after today."));
    run(async () => {
      const count = await applyRates(createBrowserSupabaseClient(), scope === "replace" ? since : EVER, scope === "replace");
      addToast(count === 1 ? "Noted the commission of 1 premium." : `Noted the commission of ${count.toLocaleString("en-IN")} premiums.`, "success");
      router.refresh();
      onDone();
    });
  }

  if (step === "scope") {
    return (
      <form method="post" onSubmit={handleScope} noValidate className="rate-editor">
        <p role="status"><b>The rate is saved.</b> It counts for premiums paid from now on.</p>
        <fieldset className="choices">
          <legend>Use it for premiums that were paid already?</legend>
          {([
            ["from-now", "No, only from now on"],
            ["missing", "Only where the commission is missing"],
            ["replace", "Also replace what was noted"]
          ] as const).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="scope" checked={scope === value} onChange={() => setScope(value)} disabled={isSaving} />
              {label}
            </label>
          ))}
        </fieldset>
        {scope === "replace" && (
          <Field label="Premiums paid since" hint="This works out every premium since that day again, for all insurers, with the rates of today.">
            {(ids) => <input {...ids} type="date" max={dayInIndia()} value={since} onChange={(event) => setSince(event.target.value)} disabled={isSaving} />}
          </Field>
        )}
        <SaveProblem error={error} onLoad={loadChange} />
        <div className="form-actions">
          <button type="submit" disabled={isSaving}>{isSaving ? "Working..." : "Done"}</button>
        </div>
      </form>
    );
  }

  return (
    <form method="post" onSubmit={handleRate} noValidate className="rate-editor">
      <div className="field-pair">
        {FIELDS.map(({ name, label, ...rest }) => (
          <Field key={name} label={label} error={problems[name]} hint={"hint" in rest ? rest.hint : undefined}>
            {(ids) => (
              <input
                {...ids} className="short-input" type="text" inputMode="decimal" autoComplete="off" value={texts[name]} disabled={isSaving}
                onChange={(event) => setTexts((before) => ({ ...before, [name]: event.target.value }))}
              />
            )}
          </Field>
        ))}
      </div>
      <SaveProblem error={error} onLoad={loadChange} />
      <div className="form-actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving..." : "Save rate"}</button>
        <button type="button" onClick={onDone} disabled={isSaving}>Cancel</button>
      </div>
    </form>
  );
}
