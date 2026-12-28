import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { errorMessage } from "@policydesk/shared/errors";
import { sendReminders } from "@/lib/reminders/send-reminders";
import { isWhatsAppConfigured, NOT_CONFIGURED } from "@/lib/reminders/whatsapp";
import { createServerSupabaseClient } from "@/lib/supabase/server";

function refuse(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getClaims();
  if (isAuthRetryableFetchError(error)) return refuse(503, errorMessage(error));
  if (!data?.claims) return refuse(401, "Your session has ended. Sign in again.");

  if (!isWhatsAppConfigured()) return refuse(503, NOT_CONFIGURED);

  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.clientIds)) return refuse(400, "The list of clients to remind is missing.");

  try {
    return NextResponse.json(await sendReminders(supabase, body.clientIds));
  } catch (error) {
    return refuse(502, `Nothing was sent. ${errorMessage(error)}`);
  }
}
