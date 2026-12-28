import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllRows, fetchOne } from "@/lib/database";
import { Client, ClientInput } from "./client.types";

export async function fetchClients(): Promise<Client[]> {
  const supabase = await createServerSupabaseClient();
  return fetchAllRows((from, to) =>
    supabase
      .from("clients")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
  );
}

export async function fetchClient(id: string): Promise<Client | null> {
  const supabase = await createServerSupabaseClient();
  return fetchOne(supabase.from("clients").select("*").eq("id", id).maybeSingle());
}

export async function createClient(input: ClientInput): Promise<Client> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("clients")
    .insert([input])
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateClient(id: string, input: Partial<ClientInput>): Promise<Client> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("clients")
    .update(input)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteClient(id: string): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("clients")
    .delete()
    .eq("id", id);

  if (error) throw error;
}
