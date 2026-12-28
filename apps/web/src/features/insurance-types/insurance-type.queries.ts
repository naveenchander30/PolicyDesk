import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { insertOnce } from "@/lib/insert-once";
import { InsuranceType, InsuranceTypeInput } from "./insurance-type.types";

/** `id` belongs to the form, so that saving it twice adds one insurance type. */
export function createInsuranceTypeFromBrowser(id: string, input: InsuranceTypeInput): Promise<void> {
  return insertOnce("insurance_types", { id, ...input });
}

export async function updateInsuranceTypeFromBrowser(id: string, input: InsuranceTypeInput): Promise<InsuranceType> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("insurance_types")
    .update(input)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}
