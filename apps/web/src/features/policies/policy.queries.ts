import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { insertOnce } from "@/lib/insert-once";
import { Policy, PolicyInput } from "./policy.types";

/** `id` belongs to the form, so that saving it twice adds one policy. */
export function createPolicyFromBrowser(id: string, input: PolicyInput): Promise<void> {
  return insertOnce("policies", { id, ...input });
}

export async function updatePolicyFromBrowser(id: string, input: Partial<PolicyInput>): Promise<Policy> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("policies")
    .update(input)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}
