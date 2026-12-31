"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { askServer } from "@/lib/api";
import { currentSubscription, stopNotificationsElsewhere } from "./this-device";

type State = "looking" | "off" | "on" | "not-possible" | "blocked";

/** Turns notifications on for the browser that shows this page. */
export function NotificationSettings({ publicKey, addresses }: { publicKey: string; /** Of all devices that have them on. */ addresses: string[] }) {
  const router = useRouter();
  const [state, setState] = useState<State>("looking");
  const [here, setHere] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const others = addresses.filter((address) => address !== here).length;

  useEffect(() => {
    let isOver = false;
    async function look() {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setState("not-possible");
      const address = (await currentSubscription())?.endpoint ?? null;
      if (isOver) return;
      setHere(address);
      if (Notification.permission === "denied") setState("blocked");
      else setState(address && addresses.includes(address) ? "on" : "off");
    }
    look().catch(() => setState("not-possible"));
    return () => { isOver = true; };
  }, [addresses]);

  async function run(work: () => Promise<void>) {
    setIsBusy(true);
    setError(null);
    try {
      await work();
      router.refresh();
    } catch (error) {
      setError(errorMessage(error));
    }
    setIsBusy(false);
  }

  const turnOn = () => run(async () => {
    if ((await Notification.requestPermission()) !== "granted") {
      if (Notification.permission === "denied") setState("blocked");
      return;
    }
    await navigator.serviceWorker.register("/sw.js");
    const { pushManager } = await navigator.serviceWorker.ready;
    // An older one can belong to another agent or to another key of the server.
    await (await pushManager.getSubscription())?.unsubscribe();
    const subscription = await Promise.race([
      pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }),
      new Promise<never>((_, give) => {
        setTimeout(() => give(new Error("The notification service of this browser does not answer. Try again, or use another browser.")), 20_000);
      })
    ]);
    try {
      await askServer("/api/settings/notifications", "POST", subscription.toJSON());
    } catch (error) {
      await subscription.unsubscribe();
      throw error;
    }
    setHere(subscription.endpoint);
    setState("on");
  });

  const turnOff = () => run(async () => {
    const subscription = await currentSubscription();
    await askServer("/api/settings/notifications", "DELETE", { endpoint: subscription?.endpoint ?? here });
    await subscription?.unsubscribe();
    setState("off");
  });

  return (
    <>
      {state === "not-possible" && <p>This browser cannot show them. On an iPhone, first add PolicyDesk to the Home Screen and open it from there.</p>}
      {state === "blocked" && <p>This browser blocks them. Allow notifications for this site in the settings of the browser, then load this page again.</p>}
      {state === "on" && <p role="status">They are on for this device.</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        {state === "off" && <button type="submit" onClick={turnOn} disabled={isBusy}>{isBusy ? "Turning on..." : "Turn on for this device"}</button>}
        {state === "on" && <button type="button" onClick={turnOff} disabled={isBusy}>Turn off for this device</button>}
        {others > 0 && state !== "looking" && (
          <button type="button" onClick={() => run(stopNotificationsElsewhere)} disabled={isBusy}>
            Turn off on {others} other device{others === 1 ? "" : "s"}
          </button>
        )}
      </div>
    </>
  );
}
