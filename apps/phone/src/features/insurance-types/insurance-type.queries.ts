import { supabase } from "@/lib/supabase";
import { InsuranceType } from "./insurance-type.types";

export async function fetchInsuranceTypes(): Promise<InsuranceType[]> {
  const { data, error } = await supabase.from("insurance_types").select("*").order("name");
  if (error) throw error;
  return data ?? [];
}
