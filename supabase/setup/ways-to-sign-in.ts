import { look, type Sql } from "./database.ts";
import type { Row, Supabase } from "./supabase.ts";
import { choose, type Terminal } from "./terminal.ts";

/** Where Google sends people back to: the web app, and the phone app. */
export const GOOGLE_CALLBACK = "/api/auth/google/callback";
export const PHONE_LINK = "policydesk://signed-in";

const CONNECTED = "select count(distinct user_id)::int as connected from auth.identities where provider = 'google'";

type Ways = { password: boolean; google: boolean };
const waysIn = (settings: Row): Ways => ({ password: settings.external_email_enabled !== false, google: settings.external_google_enabled === true });

/** What is possible now, in words. */
export function inUse(settings: Row): string {
  const { password, google } = waysIn(settings);
  return google ? (password ? "a password or Google" : "Google only") : "a password";
}

/**
 * Asks how people may sign in. Whatever they use, only accounts that were added
 * here get in, because sign-up is closed, and only the Google accounts that are
 * connected to one of them.
 */
export async function chooseWays(terminal: Terminal, supabase: Supabase, ref: string, sql: Sql): Promise<void> {
  const { say } = terminal;
  const now = await supabase.signInSettings(ref);
  const wanted = await choose<Ways>(terminal, `   How may people sign in? Now it is ${inUse(now)}.`, [
    { label: "Google only", value: { password: false, google: true } },
    { label: "Google or a password", value: { password: true, google: true } },
    { label: "A password only", value: { password: true, google: false } }
  ]);

  const changes: Row = { external_google_enabled: wanted.google, external_email_enabled: true };
  if (wanted.google) {
    if (!waysIn(now).google) Object.assign(changes, await askForClient(terminal, supabase.projectUrl(ref)));
    // Lets an agent connect their Google accounts under Settings.
    changes.security_manual_linking_enabled = true;
  }

  let isWaiting = false;
  if (!wanted.password) {
    // An account without a Google account would be locked out.
    const { accounts } = await look(sql);
    const [{ connected }] = await sql(CONNECTED);
    isWaiting = accounts.length === 0 || Number(connected) < accounts.length;
    changes.external_email_enabled = isWaiting;
  }
  await supabase.changeSignInSettings(ref, changes);

  say(`   People sign in with ${inUse(changes)} now.`);
  if (isWaiting) {
    say("   The password still works, because not every account is connected with Google yet. Sign in to PolicyDesk with it once more,");
    say("   connect your Google accounts under Settings, try them, and then choose \"Google only\" here again.");
  }
}

async function askForClient({ say, ask, askHidden }: Terminal, projectUrl: string): Promise<Row> {
  say(`
   Google has to know PolicyDesk. Make an OAuth client of the type "Web application" here:

     https://console.cloud.google.com/auth/clients

   Under "Authorised redirect URIs" add exactly this:

     ${projectUrl}/auth/v1/callback
`);
  let id = await ask("   Client ID: ");
  while (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) {
    say("   That is not a client ID. It ends with .apps.googleusercontent.com");
    id = await ask("   Client ID: ");
  }
  let secret = "";
  while (!secret) secret = await askHidden("   Client secret (it stays invisible): ");
  return { external_google_client_id: id, external_google_secret: secret };
}
