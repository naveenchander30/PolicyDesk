import { supabase } from "@/lib/supabase";
import { InsuranceType } from "./insurance-type.types";

export async function fetchInsuranceTypes(signal: AbortSignal): Promise<InsuranceType[]> {
  const { data, error } = await supabase.from("insurance_types").select("*").order("name").abortSignal(signal);
  if (error) throw error;
  return data ?? [];
}
