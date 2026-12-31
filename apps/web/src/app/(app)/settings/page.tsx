import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { googleProblem, readSignInWays } from "@policydesk/shared/sign-in";
import { GoogleAccounts } from "@/features/settings/google-accounts";
import { NotificationSettings } from "@/features/settings/notification-settings";
import { PasswordSettings } from "@/features/settings/password-settings";
import { Setting } from "@/features/settings/setting";
import { WhatsAppHelp } from "@/features/settings/whatsapp-help";
import { WhatsAppSettings } from "@/features/settings/whatsapp-settings";
import { getSupabaseEnv } from "@/lib/env";
import { ownOrigin } from "@/lib/origin";
import { publicPushKey } from "@/lib/notifications/web-push";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { type Connection, fetchCheckedConnection } from "@/lib/whatsapp/connection";
import { demoUrl } from "@/lib/whatsapp/graph";
import { hasServerSecret, SECRET_KEY_HELP, verifyToken } from "@/lib/whatsapp/secrets";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const supabase = await createServerSupabaseClient();
  const [saved, { data }, ways, devices] = await Promise.all([
    fetchCheckedConnection(supabase),
    supabase.auth.getClaims(),
    readSignInWays(getSupabaseEnv(), { signal: AbortSignal.timeout(3000), cache: "no-store" }),
    supabase.from("notification_devices").select("address")
  ]);
  const identities = ways?.google ? (await supabase.auth.getUserIdentities()).data?.identities ?? [] : [];
  const googleAccounts = identities
    .filter(({ provider }) => provider === "google")
    .map(({ identity_id, identity_data }) => ({ id: identity_id, email: String(identity_data?.email ?? "A Google account") }));
  const isPossible = hasServerSecret();
  const problem = googleProblem(new URLSearchParams(await searchParams));
  const origin = ownOrigin(await headers());

  return (
    <div className="settings-page">
      <div className="page-header">
        <h1>Settings</h1>
      </div>
      <Setting title="WhatsApp" state={whatsAppState(saved)} needsAttention={!saved || !!saved.problem || !saved.webhook_confirmed_at}>
        <WhatsAppSettings
          connection={saved && withoutWebhook(saved)}
          webhook={
            saved && isPossible
              ? { address: `${origin}/api/webhooks/whatsapp/${saved.webhook_id}`, verifyToken: verifyToken(saved.webhook_id) }
              : null
          }
          notPossible={isPossible ? null : SECRET_KEY_HELP}
          isDemo={demoUrl() !== null}
        />
        <WhatsAppHelp privacyAddress={`${origin}/privacy`} />
      </Setting>
      {isPossible && (
        <Setting title="Notifications" state={onDevices(devices.data?.length ?? 0)}>
          <p>For new messages at once, and each morning for payments that are due or late.</p>
          <NotificationSettings publicKey={publicPushKey()} addresses={(devices.data ?? []).map(({ address }) => address)} />
        </Setting>
      )}
      {ways?.google && (
        <Setting title="Google sign-in" state={googleState(googleAccounts.length)} needsAttention={!!problem}>
          <p>Only these accounts get in. They all see the same clients.</p>
          <GoogleAccounts accounts={googleAccounts} problem={problem} />
        </Setting>
      )}
      {ways?.password !== false && (
        <Setting title="Password" state={data?.claims.email}>
          <p>Changing it signs out your other devices.</p>
          <PasswordSettings email={data?.claims.email ?? ""} />
        </Setting>
      )}
      <Link href="/phone" className="setting-link">
        <h2>Phone</h2>
        <span>Connect the Android app</span>
      </Link>
    </div>
  );
}

function withoutWebhook<T extends { webhook_id: string }>({ webhook_id: _, ...rest }: T) {
  return rest;
}

function whatsAppState(connection: Connection | null): string {
  if (!connection) return "Not connected";
  if (connection.problem) return "Needs your attention";
  if (!connection.webhook_confirmed_at) return "One step left";
  return `Working, ${connection.display_address ?? connection.display_name ?? "connected"}`;
}

function onDevices(devices: number): string {
  if (devices === 0) return "Off";
  return devices === 1 ? "On for 1 device" : `On for ${devices} devices`;
}

function googleState(accounts: number): string {
  if (accounts === 0) return "No account connected";
  return accounts === 1 ? "1 account" : `${accounts} accounts`;
}
