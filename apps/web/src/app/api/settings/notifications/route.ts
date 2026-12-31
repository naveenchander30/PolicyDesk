import { NextResponse } from "next/server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { sendNotice } from "@/lib/notifications/notify";
import { isPushAddress, isWebKeys } from "@/lib/notifications/web-push";
import { readJson } from "@/lib/request-body";
import { hasServerSecret, SECRET_KEY_HELP, serverKeyHash } from "@/lib/whatsapp/secrets";

/** Adds a browser, and proves at once that a notification reaches it. */
export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    if (!hasServerSecret()) return refuse(422, SECRET_KEY_HELP);
    const { endpoint: address, keys } = (await readJson(request, 10_000)) ?? {};
    if (typeof address !== "string" || !isPushAddress(address) || !isWebKeys(keys)) {
      return refuse(422, "PolicyDesk cannot send notifications to this browser. Try Chrome, Edge, Firefox or Safari.");
    }

    const row = { kind: "web", address, keys: { p256dh: keys.p256dh, auth: keys.auth }, server_key_hash: `\\x${serverKeyHash("notifications")}` };
    const { data: device, error } = await supabase
      .from("notification_devices").upsert(row, { onConflict: "owner_id,address" }).select("id, kind, address, keys").single();
    if (error) throw error;

    const isTaken = await sendNotice(device, {
      title: "Notifications are on",
      body: "You will hear about new messages, and each morning about payments.",
      url: "/settings",
      tag: "welcome"
    });
    if (isTaken) return NextResponse.json({ id: device.id });
    await supabase.from("notification_devices").delete().eq("id", device.id);
    return refuse(502, "The notification service of this browser did not answer. Try again in a minute.");
  });
}

export function DELETE(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    const { endpoint } = (await readJson(request, 10_000)) ?? {};
    if (typeof endpoint !== "string") return refuse(400, "It is not clear which device to remove.");
    const { error } = await supabase.from("notification_devices").delete().eq("address", endpoint);
    if (error) throw error;
    return new Response(null, { status: 204 });
  });
}
