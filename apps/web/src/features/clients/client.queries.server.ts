import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllRows, fetchOne } from "@/lib/database";
import { Client } from "./client.types";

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
