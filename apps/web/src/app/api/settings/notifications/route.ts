import { NextResponse } from "next/server";
import { asAgent, refuse } from "@/lib/auth/agent";
import { firebaseKey, isPhoneAddress } from "@/lib/notifications/android";
import { sendNotice } from "@/lib/notifications/notify";
import { isPushAddress, isWebKeys } from "@/lib/notifications/web-push";
import { readJson } from "@/lib/request-body";
import { hasServerSecret, SECRET_KEY_HELP, serverKeyHash } from "@/lib/whatsapp/secrets";

type NewDevice = { kind: "web" | "android"; address: string; keys: Record<string, string> };

/** What a browser or the phone app says about itself, or why it cannot get notifications. */
function readDevice(body: Awaited<ReturnType<typeof readJson>>): NewDevice | string {
  const { kind, endpoint: address, keys } = body ?? {};
  if (kind === "android") {
    if (!firebaseKey()) return "This PolicyDesk is not set up for notifications in the Android app.";
    return isPhoneAddress(address) ? { kind, address, keys: {} } : "This phone gave no address for notifications.";
  }
  if (typeof address !== "string" || !isPushAddress(address) || !isWebKeys(keys)) {
    return "PolicyDesk cannot send notifications to this browser. Try Chrome, Edge, Firefox or Safari.";
  }
  return { kind: "web", address, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/** Adds a browser or a phone, and proves at once that a notification reaches it. The phone app comes back at every start. */
export function POST(request: Request) {
  return asAgent(request, async ({ supabase }) => {
    if (!hasServerSecret()) return refuse(422, SECRET_KEY_HELP);
    const device = readDevice(await readJson(request, 10_000));
    if (typeof device === "string") return refuse(422, device);

    const known = await supabase.from("notification_devices").select("id").eq("kind", "android").eq("address", device.address).maybeSingle();
    if (known.error) throw known.error;

    const row = { ...device, server_key_hash: `\\x${serverKeyHash("notifications")}` };
    const { data: saved, error } = await supabase
      .from("notification_devices").upsert(row, { onConflict: "owner_id,address" }).select("id, kind, address, keys").single();
    if (error) throw error;
    if (known.data) return NextResponse.json({ id: saved.id });

    const isTaken = await sendNotice(saved, {
      title: "Notifications are on",
      body: "You will hear about new messages, and each morning about payments.",
      url: device.kind === "web" ? "/settings" : "/today",
      tag: "welcome"
    });
    if (isTaken) return NextResponse.json({ id: saved.id });
    await supabase.from("notification_devices").delete().eq("id", saved.id);
    return refuse(502, `The notification service of this ${device.kind === "web" ? "browser" : "phone"} did not answer. Try again in a minute.`);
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
