import type { SupabaseClient } from "@supabase/supabase-js";
import { contactName, previewText } from "@/lib/messages/message-rules";
import { serverKey } from "@/lib/whatsapp/secrets";
import { firebaseKey, isPhoneAddress, sendToPhone } from "./android";
import { isPushAddress, isWebKeys, sendToBrowser } from "./web-push";

export type Device = { id: string; kind: string; address: string; keys: unknown };
export type Notice = {
  title: string;
  body: string;
  /** The page that opens. */
  url: string;
  /** A newer notice with the same tag takes the place of the older one. */
  tag: string;
  /** What to say instead where Google could read it on the way. */
  discreet?: { title: string; body: string };
};

type NewMessage = {
  conversation: string; kind: string; body: string;
  client_name: string | null; contact_name: string | null; contact_phone: string | null;
};

/** Belongs to the server and not to one WhatsApp connection: payments are due without WhatsApp too. */
export const deviceKey = () => serverKey("notifications");

/** Hands a notice to the service of the device. Null when it cannot be sent to such a device at all. */
function handOver({ kind, address, keys }: Device, { discreet, ...notice }: Notice): Promise<Response> | null {
  if (kind === "web") return isPushAddress(address) && isWebKeys(keys) ? sendToBrowser(address, keys, JSON.stringify(notice)) : null;
  const key = firebaseKey();
  return key && isPhoneAddress(address) ? sendToPhone(key, address, { ...notice, ...discreet }) : null;
}

/** Whether the notice was taken. Null when the device is gone for good. */
export async function sendNotice(device: Device, notice: Notice): Promise<boolean | null> {
  try {
    const response = await handOver(device, notice);
    if (!response) return false;
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) console.error("A notification was not taken:", response.status);
    return response.ok;
  } catch (error) {
    if (device.kind === "android") console.error("A notification did not reach Google:", (error as Error).message);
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
      tag: message.conversation,
      discreet: { title: "New WhatsApp message", body: "Open PolicyDesk to read it." }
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
