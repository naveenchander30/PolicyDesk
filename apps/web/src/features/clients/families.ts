import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/database";
import { recordStore } from "@/lib/record-store";

// These work with the browser's client and the server's.

/** Somebody else was faster, and nothing was saved. */
class FamilyChanged extends Error {}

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

/**
 * Moves a client into a family, or out of it with null. A family that nobody is left in goes away. `seen` is the family
 * on the screen. When the client is in another one by now, nothing changes.
 */
export async function moveToFamily(supabase: SupabaseClient, clientId: string, familyId: string | null, seen: string | null): Promise<void> {
  const store = recordStore<{ family_id: string | null }>("clients", { id: clientId }, supabase);
  if (await store.write({ family_id: familyId }, { family_id: seen })) return;
  const now = await store.read();
  if (!now) throw new Error("This client does not exist any more.");
  // Moved by an earlier try whose answer was lost, or by another device with the same idea.
  if ((now.family_id ?? null) !== familyId) throw new FamilyChanged("The family of this client was changed in the meantime. Nothing was saved.");
}

/** Starts a family with its first member, who is the contact at first. `id` belongs to the form, so that a second click adds nothing. */
export async function startFamily(supabase: SupabaseClient, id: string, name: string, clientId: string): Promise<void> {
  const { error } = await supabase.from("families").upsert({ id, name }, { onConflict: "id" });
  if (error) throw error;
  try {
    await moveToFamily(supabase, clientId, id, null);
  } catch (error) {
    // Nobody is in it, so it would stay behind as an empty family. After a lost answer the client is in it, and it stays.
    if (error instanceof FamilyChanged) await supabase.from("families").delete().eq("id", id);
    throw error;
  }
  await chooseContact(supabase, id, clientId, null);
}

/** The contact has to be a member. `seen` is the contact on the screen. */
export async function chooseContact(supabase: SupabaseClient, familyId: string, clientId: string, seen: string | null): Promise<void> {
  const store = recordStore<{ contact_client_id: string | null }>("families", { id: familyId }, supabase);
  if (await store.write({ contact_client_id: clientId }, { contact_client_id: seen })) return;
  const now = await store.read();
  if (!now) throw new Error("This family does not exist any more.");
  if (now.contact_client_id !== clientId) throw new FamilyChanged("The contact of this family was changed in the meantime. Nothing was saved.");
}
