import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

/** The permission of this browser to send it notifications. Null when there is none. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  const worker = await navigator.serviceWorker?.getRegistration("/sw.js");
  return (await worker?.pushManager?.getSubscription()) ?? null;
}

/** For signing out. The address stops working, and the server drops it when it next tries. */
export async function stopNotificationsHere() {
  await (await currentSubscription().catch(() => null))?.unsubscribe().catch(() => {});
}

/** When the other devices are signed out they must not go on showing messages either. */
export async function stopNotificationsElsewhere() {
  const here = (await currentSubscription().catch(() => null))?.endpoint ?? "";
  await createBrowserSupabaseClient().from("notification_devices").delete().neq("address", here);
}
