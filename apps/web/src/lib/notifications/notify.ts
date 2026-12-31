import type { SupabaseClient } from "@supabase/supabase-js";
import { contactName, previewText } from "@/lib/messages/message-rules";
import { serverKey } from "@/lib/whatsapp/secrets";
import { isPushAddress, isWebKeys, sendToBrowser } from "./web-push";

export type Device = { id: string; kind: string; address: string; keys: unknown };
export type Notice = {
  title: string;
  body: string;
  /** The page that opens. */
  url: string;
  /** A newer notice with the same tag takes the place of the older one. */
  tag: string;
};

type NewMessage = {
  conversation: string; kind: string; body: string;
  client_name: string | null; contact_name: string | null; contact_phone: string | null;
};

/** Belongs to the server and not to one WhatsApp connection: payments are due without WhatsApp too. */
export const deviceKey = () => serverKey("notifications");

/** Whether the notice was taken. Null when the device is gone for good. */
export async function sendNotice({ kind, address, keys }: Device, notice: Notice): Promise<boolean | null> {
  if (kind !== "web" || !isPushAddress(address) || !isWebKeys(keys)) return false;
  try {
    const { ok, status } = await sendToBrowser(address, keys, JSON.stringify(notice));
    if (status === 404 || status === 410) return null;
    if (!ok) console.error("A notification was not taken:", status);
    return ok;
  } catch {
    return false;
  }
}

async function tell(supabase: SupabaseClient, devices: Device[], notices: Notice[]) {
  await Promise.all(devices.map(async (device) => {
    for (const notice of notices) {
      if ((await sendNotice(device, notice)) !== null) continue;
      await supabase.rpc("forget_device", { p_server_key: deviceKey(), p_id: device.id });
      return;
    }
  }));
}

/** Tells the agent's devices about messages that just arrived. A problem here never touches the messages themselves. */
export async function tellAboutMessages(supabase: SupabaseClient, webhookId: string, ids: string[]) {
  if (ids.length === 0) return;
  try {
    const { data, error } = await supabase.rpc("take_new_messages", {
      p_webhook_id: webhookId, p_server_key: serverKey(webhookId), p_ids: ids
    });
    if (error) throw error;
    const { messages, devices } = data as { messages: NewMessage[]; devices: Device[] };
    // Several of one client become one notice with the newest text.
    const newest = new Map(messages.map((message) => [message.conversation, message]));
    await tell(supabase, devices, [...newest.values()].map((message) => ({
      title: contactName(message),
      body: previewText(message.kind, message.body),
      url: `/messages/${message.conversation}`,
      tag: message.conversation
    })));
  } catch (error) {
    console.error("Nobody was told about a new message:", (error as { code?: string }).code ?? "");
  }
}

const payments = (n: number) => `${n} payment${n === 1 ? "" : "s"}`;

/** Tells every agent once a day what is due and what is late. */
export async function tellAboutPayments(supabase: SupabaseClient) {
  const { data, error } = await supabase.rpc("take_due_payments", { p_server_key: deviceKey() });
  if (error) throw error;
  await Promise.all((data as { today: number; late: number; devices: Device[] }[]).map(({ today, late, devices }) =>
    tell(supabase, devices, [{
      title: today > 0 ? `${payments(today)} due today` : `${payments(late)} late`,
      body: today > 0 && late > 0 ? `${payments(late)} late. Open Today to see them.` : "Open Today to see them.",
      url: "/today",
      tag: "payments"
    }])
  ));
}
