import type { ImportKind } from "@policydesk/shared/import-fields";
import { exportFile } from "@/features/transfer/export.server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { isUuid } from "@/lib/text";

export const maxDuration = 60;

/**
 * ?format=xlsx for everything, or ?format=csv&table=clients|policies|payments for
 * one table. With &client=<id> only what belongs to that client.
 */
export function GET(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") ?? "xlsx";
    const kind = searchParams.get("table");
    const clientId = searchParams.get("client");
    if (format !== "xlsx" && format !== "csv") return refuse(400, "PolicyDesk exports Excel (xlsx) and CSV files.");
    if (kind !== null && !["clients", "policies", "payments"].includes(kind)) return refuse(400, "There is no such table.");
    if (format === "csv" && !kind) return refuse(400, "A CSV file holds one table. Say which.");
    if (clientId !== null && !isUuid(clientId)) return refuse(404, "This client does not exist any more.");

    const file = await exportFile(supabase, { format, kind: kind as ImportKind | null, clientId });
    if (!file) return refuse(404, "This client does not exist any more.");
    return new Response(file.bytes, {
      headers: {
        "Content-Type": file.type,
        "Content-Disposition": `attachment; filename="policydesk.${format}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store"
      }
    });
  });
}
