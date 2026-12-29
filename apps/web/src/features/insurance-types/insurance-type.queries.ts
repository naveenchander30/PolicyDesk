import { insertOnce } from "@/lib/insert-once";
import { InsuranceTypeInput } from "./insurance-type.types";

/** `id` belongs to the form, so that saving it twice adds one insurance type. */
export function createInsuranceTypeFromBrowser(id: string, input: InsuranceTypeInput): Promise<void> {
  return insertOnce("insurance_types", { id, ...input });
}
