import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { googleProblem, readSignInWays } from "@policydesk/shared/sign-in";
import { GoogleAccounts } from "@/features/settings/google-accounts";
import { PasswordSettings } from "@/features/settings/password-settings";
import { WhatsAppHelp } from "@/features/settings/whatsapp-help";
import { WhatsAppSettings } from "@/features/settings/whatsapp-settings";
import { getSupabaseEnv } from "@/lib/env";
import { ownOrigin } from "@/lib/origin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchCheckedConnection } from "@/lib/whatsapp/connection";
import { demoUrl } from "@/lib/whatsapp/graph";
import { hasServerSecret, SECRET_KEY_HELP, verifyToken } from "@/lib/whatsapp/secrets";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const supabase = await createServerSupabaseClient();
  const [saved, { data }, ways] = await Promise.all([
    fetchCheckedConnection(supabase),
    supabase.auth.getClaims(),
    readSignInWays(getSupabaseEnv(), { signal: AbortSignal.timeout(3000), cache: "no-store" })
  ]);
  const identities = ways?.google ? (await supabase.auth.getUserIdentities()).data?.identities ?? [] : [];
  const googleAccounts = identities
    .filter(({ provider }) => provider === "google")
    .map(({ identity_id, identity_data }) => ({ id: identity_id, email: String(identity_data?.email ?? "A Google account") }));
  const isPossible = hasServerSecret();
  const origin = ownOrigin(await headers());

  return (
    <div className="settings-page">
      <div className="page-header">
        <h1>Settings</h1>
      </div>
      <h2>WhatsApp Business number</h2>
      <p>
        Lets you chat with clients under Messages and send payment reminders. Without it, &quot;Message on WhatsApp&quot; still
        opens your own WhatsApp with a ready text.
      </p>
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
      <h2>Phone</h2>
      <p>The Android app shows the same clients and payments. <Link href="/phone">Connect a phone</Link></p>
      {ways?.google && (
        <>
          <h2>Who can sign in with Google</h2>
          <p>These Google accounts open the same clients and policies. No other Google account gets in.</p>
          <GoogleAccounts accounts={googleAccounts} problem={googleProblem(new URLSearchParams(await searchParams))} />
        </>
      )}
      {ways?.password !== false && (
        <>
          <h2>Password</h2>
          <p>You are signed in as {data?.claims.email}. Changing the password signs out your other devices.</p>
          <PasswordSettings email={data?.claims.email ?? ""} />
        </>
      )}
    </div>
  );
}

function withoutWebhook<T extends { webhook_id: string }>({ webhook_id: _, ...rest }: T) {
  return rest;
}
