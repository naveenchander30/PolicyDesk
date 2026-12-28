import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchOne } from "@/lib/database";
import { InsuranceType } from "./insurance-type.types";

export async function fetchInsuranceTypes(): Promise<InsuranceType[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("insurance_types")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function fetchInsuranceType(id: string): Promise<InsuranceType | null> {
  const supabase = await createServerSupabaseClient();
  return fetchOne(supabase.from("insurance_types").select("*").eq("id", id).maybeSingle());
}
