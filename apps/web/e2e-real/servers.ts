import { createServer } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { type Backend, PUBLIC_KEY, SECRET_KEY, startBackend } from "../../../supabase/real/backend.ts";
import { RECOVERY_MAIL } from "../../../supabase/setup/recovery-mail.ts";
import { startStandIn } from "../demo/whatsapp";

/** The app is at this port, WhatsApp's stand-in at the next, and the rest use the six after that. */
export const APP_PORT = Number(process.env.REAL_PORT ?? 3160);
const BACKEND_PORT = APP_PORT + 2;
export const APP_URL = `http://127.0.0.1:${APP_PORT}`;
export const WHATSAPP_URL = `http://127.0.0.1:${APP_PORT + 1}`;
export const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
export const MAIL_URL = `http://127.0.0.1:${BACKEND_PORT + 4}`;

const EDITOR_URL = `http://127.0.0.1:${BACKEND_PORT + 5}`;

export const AGENT = { email: "agent@example.test", password: "right-password" };
export const OTHER = { email: "other@example.test", password: "another-password" };

const folder = join(import.meta.dirname, "../../../supabase");
export const sqlFile = (path: string) => readFileSync(join(folder, path), "utf8");

export const asPublic = () => createClient(BACKEND_URL, PUBLIC_KEY, { auth: { persistSession: false } });
export async function signedIn({ email, password }: typeof AGENT) {
  const client = asPublic();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { client, id: data.user.id };
}
/** Reaches everything, as the project's owner does in the dashboard. */
export const asOwner = () => createClient(BACKEND_URL, SECRET_KEY, { auth: { persistSession: false } });

/** Runs SQL as the SQL Editor does, from a test. */
export async function sql(text: string): Promise<string> {
  const answer = await fetch(EDITOR_URL, { method: "POST", body: text });
  const result = await answer.text();
  if (!answer.ok) throw new Error(result);
  return result;
}

/** With REAL_MAIL=supabase the sign-in server sends its own mail, as in a free project without a mail server. */
export const HAS_OWN_TEXT = process.env.REAL_MAIL !== "supabase";

/** Playwright calls this before the tests, and the function it returns afterwards. */
export default async function startServers() {
  let backend: Backend | null = null;
  const whatsApp = await startStandIn(APP_PORT + 1, { delayMs: 200, isNew: true });
  // The tests run in another process than this one.
  const editor = createServer(async (request, response) => {
    let text = "";
    for await (const part of request) text += part;
    try {
      response.end(await backend!.sql(text));
    } catch (error) {
      response.writeHead(400).end((error as Error).message);
    }
  });
  const stop = async () => {
    editor.close();
    await whatsApp.stop();
    await backend?.stop();
  };
  try {
    backend = await startBackend({ port: BACKEND_PORT, siteUrl: APP_URL, recoveryMail: HAS_OWN_TEXT ? RECOVERY_MAIL : undefined });
    await backend.sql("create extension if not exists pg_cron");
    for (const { email, password } of [AGENT, OTHER]) {
      const { error } = await asOwner().auth.admin.createUser({ email, password, email_confirm: true });
      if (error) throw error;
    }
    for (const file of readdirSync(join(folder, "migrations")).sort()) await backend.sql(sqlFile(`migrations/${file}`));
    await backend.sql("notify pgrst, 'reload schema'");
    await new Promise<void>((resolve) => editor.listen(BACKEND_PORT + 5, "127.0.0.1", resolve));
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}
