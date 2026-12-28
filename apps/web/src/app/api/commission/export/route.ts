import { addDays, isDay, monthRange } from "@policydesk/shared/dates";
import { exportCommission } from "@/features/commission/commission-export.server";
import { asAgent, refuse } from "@/lib/auth/agent";

export const maxDuration = 60;

/** ?from=2026-04&until=2027-03 gives an Excel file for these months, both included. */
export function GET(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const { searchParams } = new URL(request.url);
    const from = `${searchParams.get("from")}-01`;
    const until = `${searchParams.get("until")}-01`;
    if (!isDay(from) || !isDay(until) || from > until) return refuse(400, "Choose the first and the last month.");

    const bytes = await exportCommission(supabase, from, addDays(monthRange(until).nextStart, -1));
    return new Response(bytes, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="policydesk-commission-${from.slice(0, 7)}-${until.slice(0, 7)}.xlsx"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store"
      }
    });
  });
}
