import { stopNotifications } from "./notifications";
import { endSession } from "./supabase";

/** Signs out on this phone only, so not in the web app. Works without a connection too. */
export async function signOut(): Promise<void> {
  await stopNotifications();
  await endSession();
}
