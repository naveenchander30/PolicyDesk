// A project with all migrations and two agents, for the tests about messages.

import { createHash, randomUUID } from "node:crypto";
import { MIGRATIONS, type Row, type Run, startPostgres } from "./project";

export const PHONE = "+919876543210";
export const address = (agent: string) => `address-of-${agent}`.padEnd(32, "-");
export const hash = (key: string) => createHash("sha256").update(key).digest("hex");

export const message = (facts: object = {}) => ({
  type: "message", id: "wamid.1", phone: PHONE, userId: null, name: "Asha", at: "2026-12-22T06:00:00Z",
  direction: "in", kind: "text", body: "Hello", allowed: null, ...facts
});

export async function startMessages({ open }: { open: boolean }) {
  const project = await startPostgres();
  const { db, runInSqlEditor, requestsAs, createAccount } = project;
  await project.createProject({ open });
  await project.addStorage();
  const agentA = await createAccount("agent-a@example.test");
  for (const file of MIGRATIONS.slice(1)) await runInSqlEditor(file);
  const agentB = await createAccount("agent-b@example.test");
  const publicKey = requestsAs("anon");
  const asA = requestsAs("authenticated", agentA);
  const asB = requestsAs("authenticated", agentB);

  async function connect(run: Run, agent: string, token: string | null = `token-${agent}`) {
    await run("select connect_channel($1, $2, $3, $4, $5, $6, $7, $8, $9)", [
      `number-${agent}`, "account", address(agent), hash(`key-${agent}`), token, token && `secret-${agent}`,
      "Asha Insurance", "+91 80000 00001", "GREEN"
    ]);
  }

  const deliver = (agent: string, events: object[], key = `key-${agent}`, run = publicKey) =>
    run("select receive_channel_events($1, $2, $3)", [address(agent), key, JSON.stringify(events)]);

  async function sendFrom(run: Run, conversation: unknown, facts: Row = {}) {
    const row = { id: randomUUID(), conversation_id: conversation, direction: "out", status: "pending", body: "Hi", ...facts };
    const columns = Object.keys(row);
    await run(
      `insert into messages (${columns.join(", ")}) values (${columns.map((_, i) => `$${i + 1}`).join(", ")})`,
      Object.values(row)
    );
    return row.id as string;
  }

  /** Leaves one client, Asha, who belongs to agent A. */
  async function startOver() {
    await db.exec("truncate clients, insurance_types, channel_connections, conversations, imports, insurers, families, removed_files cascade");
    const [{ id }] = await asA("insert into clients (name, phone) values ('Asha', '98765 43210') returning id");
    return id as string;
  }

  return {
    db, runInSqlEditor, requestsAs, agentA, agentB, publicKey, asA, asB,
    admin: requestsAs("project_admin"), connect, deliver, sendFrom, startOver
  };
}
