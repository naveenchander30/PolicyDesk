import { insertOnce } from "@/lib/insert-once";
import { ClientInput } from "./client.types";

/** `id` belongs to the form, so that saving it twice adds one client. */
export function createClientFromBrowser(id: string, input: ClientInput): Promise<void> {
  return insertOnce("clients", { id, ...input });
}
