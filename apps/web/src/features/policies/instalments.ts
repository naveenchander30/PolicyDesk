import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/database";
import type { PolicyInput } from "./policy.types";

// These work with the browser's client and the server's.

type Instalment = { due_date: string; amount_due: number };

/** What saving a policy would do to its payments. */
export type InstalmentPreview = {
  added: Instalment[];
  /** As they are now. */
  removed: Instalment[];
  /** With their new amount. */
  changed: Instalment[];
  /** Payments that the agent made and that count as an instalment, so that none is added for them. They have the same amount. */
  counted: Instalment[];
  /** Payments that the agent made close to one that is added, with another amount. Perhaps one of the two is too much. */
  near: Instalment[];
  /** Not asked for, because the policy was paused then. addMissedInstalments() adds them. */
  missed: Instalment[];
  /** The first instalment after those. PolicyDesk creates it 60 days before. Null when there is none. */
  next_day: string | null;
};

/** Asks the database, which tries the change and takes it back. `id` is left out for a policy that is not saved yet. */
export async function previewInstalments(
  supabase: SupabaseClient,
  policy: Partial<PolicyInput> & ({ id: string } | Pick<PolicyInput, "client_id" | "insurance_type_id">)
): Promise<InstalmentPreview> {
  const { data, error } = await supabase.rpc("preview_instalments", { p_policy: policy });
  if (error) throw error;
  return data;
}

/** Told after every part of a long job: what this part added, and how many of all are done. */
export type OnPart = (part: { added: number; done: number; total: number }) => void;

/** Creates a part of what is due by now, about 300 payments at most, so that it is never stopped halfway. 0 when nothing is left. */
export async function createSomeInstalments(supabase: SupabaseClient): Promise<number> {
  const { data, error } = await supabase.rpc("ensure_instalments");
  if (error) throw error;
  return data;
}

/** Creates what is due by now. Call it once when the app is opened. Calling it again, or twice at once, adds nothing. */
export async function ensureInstalments(supabase: SupabaseClient): Promise<number> {
  let created = 0;
  for (;;) {
    const some = await createSomeInstalments(supabase);
    if (some === 0) return created;
    created += some;
  }
}

/** Asks for the instalments of the time in which the policy was paused. Only when the agent chooses it, after saving. */
export async function addMissedInstalments(supabase: SupabaseClient, policyId: string): Promise<number> {
  const { data, error } = await supabase.rpc("add_missed_instalments", { p_policy_id: policyId });
  if (error) throw error;
  return data;
}

/**
 * Switches instalments on for the policies of an import. Only for those with a premium, a frequency and a
 * first day that is not in the past: whether older premiums were paid is something only the agent knows.
 */
export async function startInstalmentsOfImport(
  supabase: SupabaseClient,
  importId: string,
  today: string,
  onPart: OnPart = () => {}
): Promise<{ started: number; left: number }> {
  const ready = await fetchAllRows<{ id: string }>((from, to) =>
    supabase
      .from("policies")
      .select("id", { count: "exact" })
      .eq("import_id", importId)
      .eq("auto_instalments", false)
      .eq("status", "active")
      .gte("due_date", today)
      .not("premium_amount", "is", null)
      .not("frequency", "is", null)
      .order("id")
      .range(from, to)
  );
  // In parts, because the database stops a request that takes too long. After a failure, a second try does the rest.
  let started = 0;
  for (let from = 0; from < ready.length; from += 100) {
    const { data, error } = await supabase
      .from("policies")
      .update({ auto_instalments: true })
      .in("id", ready.slice(from, from + 100).map(({ id }) => id))
      .eq("auto_instalments", false)
      .select("id");
    if (error) throw error;
    started += data.length;
    onPart({ added: data.length, done: Math.min(from + 100, ready.length), total: ready.length });
  }

  const { count, error: countError } = await supabase
    .from("policies")
    .select("id", { count: "exact", head: true })
    .eq("import_id", importId)
    .eq("auto_instalments", false);
  if (countError) throw countError;
  if (count === null) throw new Error("The database did not return a count.");
  return { started, left: count };
}
