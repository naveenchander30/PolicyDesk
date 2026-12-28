import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/database";

// These work with the browser's client and the server's.

export type Family = {
  id: string;
  name: string;
  /** Who is told about the payments of all. Null until one is chosen. */
  contact_client_id: string | null;
  members: { id: string; name: string; phone: string }[];
};

type FamilyRow = Omit<Family, "members"> & { clients: Family["members"] };

export async function fetchFamilies(supabase: SupabaseClient): Promise<Family[]> {
  const rows = await fetchAllRows<FamilyRow>((from, to) =>
    supabase
      .from("families")
      // Families and clients are linked twice, by the members and by the contact.
      .select("id, name, contact_client_id, clients!clients_family_id_fkey(id, name, phone)", { count: "exact" })
      .order("name")
      .order("id")
      .range(from, to)
      .overrideTypes<FamilyRow[], { merge: false }>()
  );
  return rows.map(({ clients, ...family }) => ({ ...family, members: clients.sort((a, b) => a.name.localeCompare(b.name)) }));
}

/** Moves a client into a family, or out of any with null. A family that nobody is left in goes away. */
export async function moveToFamily(supabase: SupabaseClient, clientId: string, familyId: string | null): Promise<void> {
  const { data, error } = await supabase.from("clients").update({ family_id: familyId }).eq("id", clientId).select("id");
  if (error) throw error;
  if (data.length === 0) throw new Error("This client does not exist any more.");
}

/** Starts a family with its first member, who is the contact at first. `id` belongs to the form, so that a second click adds nothing. */
export async function startFamily(supabase: SupabaseClient, id: string, name: string, clientId: string): Promise<void> {
  const { error } = await supabase.from("families").upsert({ id, name }, { onConflict: "id" });
  if (error) throw error;
  await moveToFamily(supabase, clientId, id);
  await chooseContact(supabase, id, clientId);
}

/** The contact has to be a member. */
export async function chooseContact(supabase: SupabaseClient, familyId: string, clientId: string | null): Promise<void> {
  const { data, error } = await supabase.from("families").update({ contact_client_id: clientId }).eq("id", familyId).select("id");
  if (error) throw error;
  if (data.length === 0) throw new Error("This family does not exist any more.");
}
