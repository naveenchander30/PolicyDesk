import { supabase } from "@/lib/supabase";
import type { PolicyInput } from "./policy.types";

type Instalment = { due_date: string; amount_due: number };

/** What saving a policy would do to its payments. */
export type InstalmentPreview = {
  added: Instalment[];
  /** As they are now. */
  removed: Instalment[];
  /** With their new amount. */
  changed: Instalment[];
  /** Payments that the agent made with the same amount. They count as an instalment, so none is added for them. */
  counted: Instalment[];
  /** Payments that the agent made close to one that is added, with another amount. Perhaps one of the two is too much. */
  near: Instalment[];
  /** Not asked for, because the policy was paused then. addMissedInstalments() adds them. */
  missed: Instalment[];
  /** The first instalment after those. PolicyDesk creates it 60 days before. Null when there is none. */
  next_day: string | null;
};

/** Asks the database, which tries the change and takes it back. A policy that is not saved yet has no `id`. */
export async function previewInstalments(
  policy: Partial<PolicyInput> & { id?: string },
  signal: AbortSignal,
): Promise<InstalmentPreview> {
  const { data, error } = await supabase.rpc("preview_instalments", { p_policy: policy }).abortSignal(signal);
  if (error) throw error;
  return data;
}

/** Creates a part of what is due by now, about 300 payments at most. 0 when nothing is left. */
export async function createSomeInstalments(signal: AbortSignal): Promise<number> {
  const { data, error } = await supabase.rpc("ensure_instalments").abortSignal(signal);
  if (error) throw error;
  return data;
}

/** Adds the instalments of the time in which the policy was paused. Doing it again adds nothing. */
export async function addMissedInstalments(policyId: string, signal: AbortSignal): Promise<number> {
  const { data, error } = await supabase
    .rpc("add_missed_instalments", { p_policy_id: policyId })
    .abortSignal(signal);
  if (error) throw error;
  return data;
}
