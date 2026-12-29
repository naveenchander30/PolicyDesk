import { insertOnce } from "@/lib/insert-once";
import { PolicyInput } from "./policy.types";

/** `id` belongs to the form, so that saving it twice adds one policy. */
export function createPolicyFromBrowser(id: string, input: PolicyInput): Promise<void> {
  return insertOnce("policies", { id, ...input });
}
