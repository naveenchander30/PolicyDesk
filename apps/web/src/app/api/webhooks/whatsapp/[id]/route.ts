import type { SupabaseClient } from "@supabase/supabase-js";
import { tellAboutMessages } from "@/lib/notifications/notify";
import { readBody } from "@/lib/request-body";
import { createVisitorSupabaseClient } from "@/lib/supabase/visitor";
import { openSecrets } from "@/lib/whatsapp/connection";
import { isSignedByMeta, isWebhookId, sameText, serverKey, verifyToken } from "@/lib/whatsapp/secrets";
import { type ChannelEvent, readDelivery } from "@/lib/whatsapp/webhook-events";

// Meta says that a delivery has at most 3 MB.
const LARGEST_DELIVERY = 4 * 1024 * 1024;

type Context = { params: Promise<{ id: string }> };

const reply = (status: number, text = "") =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" } });

// Supabase stops a request without a signed-in agent after 3 seconds, and Meta
// puts up to 1,000 updates into one delivery.
const AT_ONCE = 100;

async function record(supabase: SupabaseClient, webhookId: string, events: ChannelEvent[]) {
  // When a later part fails, Meta sends everything again. What is recorded already
  // is then recognised.
  for (let i = 0; i < events.length; i += AT_ONCE) {
    const { data, error } = await supabase.rpc("receive_channel_events", {
      p_webhook_id: webhookId,
      p_server_key: serverKey(webhookId),
      p_events: events.slice(i, i + AT_ONCE)
    });
    if (error) throw error;
    if (data > 0) console.error(`${data} updates from WhatsApp were left out, because the database cannot store them.`);
  }
}

/** Meta checks the address once, when the agent enters it. */
export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isWebhookId(id)) return reply(404);

  const query = new URL(request.url).searchParams;
  try {
    const isRight = query.get("hub.mode") === "subscribe" && sameText(query.get("hub.verify_token") ?? "", verifyToken(id));
    if (!isRight) return reply(403);
    await record(createVisitorSupabaseClient(), id, [{ type: "confirmed" }]);
  } catch (error) {
    return unavailable(error);
  }
  return reply(200, query.get("hub.challenge") ?? "");
}

/**
 * Takes in messages and statuses. It answers 200 only when they are recorded:
 * Meta delivers again after any other answer, for up to 7 days, and has no other
 * way to get them back.
 */
export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isWebhookId(id)) return reply(404);

  try {
    const supabase = createVisitorSupabaseClient();
    const secrets = await openSecrets(supabase, id);
    if (!secrets) return reply(404);

    // Only now, so that a stranger who makes up an address cannot fill the memory.
    const body = await readBody(request, LARGEST_DELIVERY);
    if (!body) return reply(413);

    if (!isSignedByMeta(body, request.headers.get("x-hub-signature-256"), secrets.appSecret)) {
      // Nobody else knows this address, so the app secret in Settings is
      // probably wrong. The agent should hear about it.
      await record(supabase, id, [{ type: "refused" }]);
      return reply(401);
    }

    const events = readDelivery(parse(body), secrets.numberId);
    if (events.length > 0) await record(supabase, id, events);
    await tellAboutMessages(supabase, id, events.flatMap((event) => (event.type === "message" && event.direction === "in" ? [event.id] : [])));
    return reply(200);
  } catch (error) {
    return unavailable(error);
  }
}

function parse(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}

function unavailable(error: unknown) {
  const { code, message } = error as { code?: string; message?: string };
  // The connection was removed. The text of a message must not end up in a log.
  if (code === "42501") return reply(404);
  console.error("A WhatsApp delivery could not be recorded:", code ?? "", message);
  return reply(503);
}
