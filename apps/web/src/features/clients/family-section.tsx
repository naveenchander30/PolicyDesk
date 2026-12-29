"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { Field } from "@/components/field";
import { useToast } from "@/components/toast-context";
import { newId } from "@/lib/new-id";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { chooseContact, type Family, moveToFamily, startFamily } from "./families";

type FamilySectionProps = {
  client: { id: string; name: string };
  families: Family[];
};

/** Who belongs together, and which of them is told about the payments of all. */
export function FamilySection({ client, families }: FamilySectionProps) {
  const router = useRouter();
  const { addToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const family = families.find(({ members }) => members.some(({ id }) => id === client.id));

  /** Answers whether it worked. */
  async function run(work: (supabase: ReturnType<typeof createBrowserSupabaseClient>) => Promise<void>, done: string) {
    setIsBusy(true);
    try {
      await work(createBrowserSupabaseClient());
      addToast(done, "success");
      setIsOpen(false);
      router.refresh();
    } catch (error) {
      addToast(errorMessage(error), "error");
      // The page may be the reason: it can be older than what another device has saved.
      router.refresh();
    }
    setIsBusy(false);
  }

  if (!family) {
    return (
      <section aria-labelledby="family">
        <div className="section-heading">
          <h2 id="family">Family</h2>
          {!isOpen && <button className="button button-secondary" onClick={() => setIsOpen(true)}>Add to a family</button>}
        </div>
        {!isOpen && <p className="quiet section-line">Not in a family. Clients of one family can be told about their payments in one message.</p>}
        {isOpen && (
          <FamilyForm
            client={client}
            families={families}
            isBusy={isBusy}
            onCancel={() => setIsOpen(false)}
            onSave={(work) => run(work, `${client.name} is in a family now.`)}
          />
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby="family">
      <div className="section-heading">
        <h2 id="family">Family {family.name}</h2>
        <button
          className="button button-secondary"
          disabled={isBusy}
          onClick={() => run((supabase) => moveToFamily(supabase, client.id, null, family.id), `${client.name} is not in the family ${family.name} any more.`)}
        >
          Leave the family
        </button>
      </div>
      <ul className="document-list">
        {family.members.map((member) => {
          const isContact = member.id === family.contact_client_id;
          return (
            <li key={member.id}>
              {member.id === client.id ? <b>{member.name}</b> : <Link href={`/clients/${member.id}`}>{member.name}</Link>}
              <i>{isContact ? "Contact for the family" : member.phone}</i>
              {isContact ? (
                <p>Gets the due list of the whole family from you. Make sure that everybody agrees to that.</p>
              ) : (
                <button
                  className="quiet-button"
                  disabled={isBusy}
                  aria-label={`Make ${member.name} the contact`}
                  onClick={() => run((supabase) => chooseContact(supabase, family.id, member.id, family.contact_client_id), `${member.name} is the contact now.`)}
                >
                  Make contact
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="quiet section-line">
        {!family.contact_client_id && "Nobody is the contact, so each of them gets a message of their own. "}
        Reminders over the connected number still go to each client alone.
      </p>
    </section>
  );
}

type FamilyFormProps = FamilySectionProps & {
  isBusy: boolean;
  onCancel: () => void;
  onSave: (work: (supabase: ReturnType<typeof createBrowserSupabaseClient>) => Promise<void>) => void;
};

function FamilyForm({ client, families, isBusy, onCancel, onSave }: FamilyFormProps) {
  const [newFamilyId] = useState(newId);
  const [familyId, setFamilyId] = useState("");
  const [name, setName] = useState(client.name.trim().split(/\s+/).at(-1) ?? "");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (familyId) return onSave((supabase) => moveToFamily(supabase, client.id, familyId, null));
    if (!name.trim()) return setError("Enter a name for the family.");
    onSave((supabase) => startFamily(supabase, newFamilyId, name.trim(), client.id));
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate className="section-line">
      {families.length > 0 && (
        <Field label="Which family?">
          {(ids) => (
            <select {...ids} value={familyId} onChange={(event) => setFamilyId(event.target.value)} disabled={isBusy}>
              <option value="">A new family</option>
              {families.map(({ id, name, members }) => (
                <option key={id} value={id}>{name} ({members.map((member) => member.name).join(", ")})</option>
              ))}
            </select>
          )}
        </Field>
      )}
      {!familyId && (
        <Field label="Name of the family" error={error} hint={`${client.name} is its contact at first. Add the others from their own pages.`}>
          {(ids) => <input {...ids} type="text" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} disabled={isBusy} />}
        </Field>
      )}
      <div className="form-actions">
        <button type="submit" disabled={isBusy}>{isBusy ? "Saving..." : familyId ? "Add to this family" : "Start a family"}</button>
        <button type="button" onClick={onCancel} disabled={isBusy}>Cancel</button>
      </div>
    </form>
  );
}
