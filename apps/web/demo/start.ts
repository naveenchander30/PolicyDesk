// The parts behind `npm run demo`: a Supabase project and WhatsApp, both invented, both on this computer only.

import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { MIGRATIONS, startPostgres } from "../../../supabase/tests/project.ts";
import { verifyToken } from "../src/lib/whatsapp/secrets.ts";
import { addClientBook, phoneOf } from "./data.ts";
import { PUBLIC_KEY, startSupabase } from "./supabase.ts";
import { DEMO, startStandIn } from "./whatsapp.ts";

type Agent = { email: string; password: string };
export type Servers = Awaited<ReturnType<typeof startClientBook>>;

/** Uses the given port for Supabase and the next one for WhatsApp. */
export async function startClientBook({ port, agent }: { port: number; agent: Agent }) {
  const project = await startPostgres();
  await project.createProject({ open: false });
  await project.addStorage();
  for (const sql of MIGRATIONS.slice(1)) await project.runInSqlEditor(sql);
  const id = await project.createAccount(agent.email);
  await addClientBook(project.requestsAs("authenticated", id));

  const supabase = await startSupabase({
    port, project, accounts: [{ id, ...agent }],
    onRecovery: (link) => console.log(`\nNo mail is sent in the demo. This is the link to choose a new password:\n${link}\n`)
  });
  const whatsApp = await startStandIn(port + 1);
  return {
    whatsApp,
    /** What the web app has to know. */
    settings: { NEXT_PUBLIC_SUPABASE_URL: supabase.url, NEXT_PUBLIC_SUPABASE_ANON_KEY: PUBLIC_KEY, WHATSAPP_DEMO_URL: whatsApp.url },
    stop: async () => {
      await Promise.all([supabase.stop(), whatsApp.stop()]);
      await project.db.close();
    }
  };
}

/** A page with one line of text, so that opening a policy's document shows something. */
function pdf(text: string): Uint8Array<ArrayBuffer> {
  const page = `BT /F 16 Tf 60 760 Td (${text}) Tj ET`;
  const parts = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> >>",
    `<< /Length ${page.length} >>\nstream\n${page}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  ];
  let file = "%PDF-1.4\n";
  const starts = parts.map((part, i) => {
    const start = file.length;
    file += `${i + 1} 0 obj\n${part}\nendobj\n`;
    return start;
  });
  const table = starts.map((start) => `${String(start).padStart(10, "0")} 00000 n \n`).join("");
  return new TextEncoder().encode(
    `${file}xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF\n`
  );
}

/** Connects the WhatsApp number through the app itself, and lets a few clients write. Adds a document to one policy. */
export async function addChats({ whatsApp, settings }: Servers, url: string, agent: Agent) {
  const cookies = new Map<string, string>();
  const supabase = createServerClient(settings.NEXT_PUBLIC_SUPABASE_URL, settings.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: { getAll: () => [], setAll: (list) => list.forEach(({ name, value }) => cookies.set(name, value)) }
  });
  const { data: { session }, error } = await supabase.auth.signInWithPassword(agent);
  if (error) throw error;
  const ask = async (path: string, body: object) => {
    const answer = await fetch(url + path, {
      method: "POST",
      headers: { Origin: url, "Content-Type": "application/json", Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") },
      body: JSON.stringify(body)
    });
    if (!answer.ok) throw new Error(`${path} answered ${answer.status}: ${await answer.text()}`);
  };
  const db = createClient(settings.NEXT_PUBLIC_SUPABASE_URL, settings.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    accessToken: async () => session!.access_token
  });

  await ask("/api/settings/whatsapp", { numberId: DEMO.numberId, accountId: DEMO.accountId, accessToken: DEMO.accessToken, appSecret: DEMO.appSecret });
  const { data: connection } = await db.from("channel_connections").select("webhook_id").single();
  await whatsApp.setWebhook(`${url}/api/webhooks/whatsapp/${connection!.webhook_id}`, verifyToken(connection!.webhook_id));

  const write = async (name: string, minutesAgo: number, message: Omit<Parameters<typeof whatsApp.writeAs>[0], "from" | "name" | "at">) => {
    const answer = await whatsApp.writeAs({ from: phoneOf(name).replace(/\D/g, ""), name, at: new Date(Date.now() - minutesAgo * 60_000), ...message });
    if (!answer?.ok) throw new Error(`The message of a client was refused (${answer?.status}).`);
  };
  await write("Asha Rao", 190, { text: "Hello, is my car policy still open for payment?" });
  const { data: talk } = await db.from("conversations").select("id").single();
  await ask("/api/messages/send", { id: crypto.randomUUID(), conversationId: talk!.id, text: "Yes. Please pay it this week, then the policy goes on without a gap." });
  // WhatsApp counts in whole seconds, and this one comes after the answer.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await write("Asha Rao", 0, { text: "Thank you, I will pay it by UPI today." });
  await write("Imran Khan", 45, { file: { kind: "document", type: "application/pdf", name: "Receipt.pdf", bytes: pdf("An invented receipt") } });
  await write("Meera Nair", 12, { text: "Can I pay on the 5th this month?" });

  const { data: policy } = await db.from("policies").select("id, owner_id").eq("policy_number", "BG-M-20418").single();
  const [id, bytes] = [crypto.randomUUID(), pdf("An invented policy document")];
  const row = await db.from("policy_files").insert({ id, policy_id: policy!.id, file_name: "Motor policy BG-M-20418.pdf", size: bytes.length });
  if (row.error) throw row.error;
  const saved = await db.storage.from("policy-files").upload(`${policy!.owner_id}/${id}`, bytes, { contentType: "application/pdf" });
  if (saved.error) throw saved.error;
}
