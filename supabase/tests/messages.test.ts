// @vitest-environment node

// The real migration files in a real Postgres: what the tables for messages
// accept, and what a stranger and a second agent can reach.

import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { whatsAppNumber } from "../../apps/web/src/lib/phone";
import { MIGRATIONS, readFile, type Row, type Run, startPostgres } from "./project";

const { db, createProject, addStorage, runInSqlEditor, requestsAs, createAccount } = await startPostgres();
afterAll(() => db.close());

// Children first, so that deleting in this order never meets a link.
const TABLES = ["message_permissions", "messages", "conversations", "channel_connections"] as const;
const VIEWS = ["conversation_overview", "client_permissions"] as const;
const PHONE = "+919876543210";

const publicKey = requestsAs("anon");
const admin = requestsAs("project_admin");
const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const address = (agent: string) => `address-of-${agent}`.padEnd(32, "-");

let asA: Run;
let asB: Run;
let agentA: string;
let agentB: string;
let asha: string;

async function connect(run: Run, agent: string, token: string | null = `token-${agent}`) {
  const [{ id }] = await run("select connect_channel($1, $2, $3, $4, $5, $6, $7, $8, $9) as id", [
    `number-${agent}`, "account", address(agent), hash(`key-${agent}`), token, token && `secret-${agent}`,
    "Asha Insurance", "+91 80000 00001", "GREEN"
  ]);
  return id as string;
}

const deliver = (agent: string, events: object[], key = `key-${agent}`, run = publicKey) =>
  run("select receive_channel_events($1, $2, $3)", [address(agent), key, JSON.stringify(events)]);

const message = (facts: object = {}) => ({
  type: "message", id: "wamid.1", phone: PHONE, userId: null, name: "Asha", at: "2026-12-22T06:00:00Z",
  direction: "in", kind: "text", body: "Hello", allowed: null, ...facts
});

async function sendFrom(run: Run, conversation: unknown, facts: Row = {}) {
  const row = { id: randomUUID(), conversation_id: conversation, direction: "out", status: "pending", body: "Hi", ...facts };
  const columns = Object.keys(row);
  await run(
    `insert into messages (${columns.join(", ")}) values (${columns.map((_, i) => `$${i + 1}`).join(", ")})`,
    Object.values(row)
  );
  return row.id as string;
}

async function setUp(open: boolean) {
  await createProject({ open });
  await addStorage();
  agentA = await createAccount("agent-a@example.test");
  asA = requestsAs("authenticated", agentA);
  for (const file of MIGRATIONS.slice(1)) await runInSqlEditor(file);
  agentB = await createAccount("agent-b@example.test");
  asB = requestsAs("authenticated", agentB);
}

async function emptyTables() {
  await db.exec("truncate clients, insurance_types, channel_connections, conversations cascade");
  [{ id: asha }] = (await asA("insert into clients (name, phone) values ('Asha', '98765 43210') returning id")) as { id: string }[];
}

describe.each([["open to everyone", true], ["closed", false]] as const)("a project where new tables are %s", (_, open) => {
  beforeAll(() => setUp(open));
  beforeEach(async () => {
    await emptyTables();
    await connect(asA, "a");
    await connect(asB, "b");
    await deliver("a", [message({ allowed: true })]);
    await deliver("b", [message({ allowed: true })]);
  });

  it("reports the tables as protected, also after every file ran a second time", async () => {
    for (const file of MIGRATIONS) await runInSqlEditor(file);
    const [{ rows }] = await runInSqlEditor(readFile("check-access.sql"));
    const access = Object.fromEntries(rows.map((row) => [row.table_name, String(row.access).split(":")[0]]));
    expect(Object.keys(access)).toHaveLength(12);
    expect(access.channel_secrets).toBe("SEALED");
    delete access.channel_secrets;
    expect(new Set(Object.values(access))).toEqual(new Set(["PROTECTED"]));
  });

  it("notices a view that ignores the rules, and secrets that can be read", async () => {
    const accessOf = async (table: string) =>
      (await runInSqlEditor(readFile("check-access.sql")))[0].rows.find((row) => row.table_name === table)!.access;
    await runInSqlEditor("alter view conversation_overview reset (security_invoker); grant select on channel_secrets to authenticated");
    expect(await accessOf("conversation_overview")).toMatch(/^SHARED/);
    expect(await accessOf("channel_secrets")).toMatch(/^OPEN/);
    await runInSqlEditor(MIGRATIONS[3]);
    expect(await accessOf("conversation_overview")).toMatch(/^PROTECTED/);
    expect(await accessOf("channel_secrets")).toMatch(/^SEALED/);
  });

  it.each([...TABLES, ...VIEWS, "channel_secrets"])("gives nothing from %s to the public key", async (table) => {
    await expect(publicKey(`select * from ${table}`)).rejects.toThrow("permission denied");
    // A view with a join cannot be changed by anyone.
    await expect(publicKey(`delete from ${table}`)).rejects.toThrow(/permission denied|cannot delete from view/);
  });

  it.each(TABLES)("keeps agent A's %s from agent B", async (table) => {
    const everything = () => db.query(`select * from ${table} where owner_id = $1`, [agentA]).then((r) => r.rows);
    const before = await everything();
    expect(before.length).toBeGreaterThan(0);

    expect(await asB(`select owner_id from ${table}`)).toEqual([{ owner_id: agentB }]);
    await asB(`update ${table} set owner_id = $1`, [agentB]);
    await expect(asB(`update ${table} set owner_id = $1`, [agentA])).rejects.toThrow(/row-level security|foreign key/);
    await expect(
      asB(`insert into ${table} select (jsonb_populate_record(own, $1)).* from ${table} own`, [
        { id: randomUUID(), owner_id: agentA, webhook_id: randomUUID(), external_id: "other", contact_phone: "+911" }
      ])
    ).rejects.toThrow("row-level security");
    await asB(`delete from ${table}`);
    expect(await everything()).toEqual(before);
  });

  it.each(VIEWS)("shows agent B only their own rows in %s", async (view) => {
    await asB("insert into clients (name, phone) values ('Bela', '9876543210')");
    expect(await asB(`select owner_id from ${view}`)).toEqual([{ owner_id: agentB }]);
  });

  it("does not let agent B link to agent A's records", async () => {
    const [{ id: conversation }] = await asA("select id from conversations");
    const [{ id: messageOfA }] = await asA("select id from messages");
    await expect(sendFrom(asB, conversation)).rejects.toThrow("foreign key");
    await expect(asB("update conversations set client_id = $1", [asha])).rejects.toThrow("foreign key");
    await expect(asB("update message_permissions set client_id = $1", [asha])).rejects.toThrow("foreign key");
    const type = await asB("insert into insurance_types (name) values ('Motor') returning id");
    const client = await asB("insert into clients (name, phone) values ('Bela', '1') returning id");
    const policy = await asB("insert into policies (client_id, insurance_type_id) values ($1, $2) returning id", [client[0].id, type[0].id]);
    const payment = await asB("insert into payments (policy_id) values ($1) returning id", [policy[0].id]);
    await expect(
      asB("insert into reminder_logs (payment_id, message_id) values ($1, $2)", [payment[0].id, messageOfA])
    ).rejects.toThrow("foreign key");
  });

  it("shows the stored secrets to nobody, not even their agent", async () => {
    for (const run of [asA, asB]) {
      await expect(run("select * from channel_secrets")).rejects.toThrow("permission denied");
      await expect(run("update channel_secrets set access_token = ''")).rejects.toThrow("permission denied");
    }
    const read = "select * from channel_secrets_for($1, $2)";
    expect(await asA(read, [address("a"), hash("key-a")])).toEqual([]);
    expect(await asB(read, [address("a"), "key-b"])).toEqual([]);
    expect(await publicKey(read, [address("a"), "key-a"])).toEqual([
      { external_id: "number-a", access_token: "token-a", app_secret: "secret-a" }
    ]);
  });

  it("accepts deliveries only with the key of that connection", async () => {
    const forged = [message({ id: "wamid.forged" })];
    await expect(deliver("a", forged, "key-b")).rejects.toThrow("no such connection");
    await expect(deliver("a", forged, "")).rejects.toThrow("no such connection");
    await expect(deliver("nobody", forged)).rejects.toThrow("no such connection");
    // Agents have no use for this door.
    await expect(deliver("a", forged, "key-a", asA)).rejects.toThrow("permission denied");
    await deliver("b", forged);
    expect(await asA("select external_id from messages")).toEqual([{ external_id: "wamid.1" }]);
  });

  it("needs a signed-in agent to connect a number", async () => {
    await expect(connect(publicKey, "a")).rejects.toThrow("permission denied");
    await expect(connect(requestsAs("authenticated"), "a")).rejects.toThrow("Sign in first");
  });

  it("does not run the trigger functions for anyone", async () => {
    for (const run of [publicKey, asA]) {
      await expect(run("select keep_message_status()")).rejects.toThrow("permission denied");
    }
  });

  it("keeps each agent's files in their own folder", async () => {
    const add = "insert into storage.objects (bucket_id, name) values ('message-files', $1)";
    await asA(add, [`${agentA}/one`]);
    await expect(asB(add, [`${agentA}/two`])).rejects.toThrow("row-level security");
    await expect(asB(add, ["loose"])).rejects.toThrow("row-level security");
    await expect(publicKey(add, [`${agentA}/two`])).rejects.toThrow("row-level security");
    expect(await asB("select name from storage.objects")).toEqual([]);
    expect(await publicKey("select name from storage.objects")).toEqual([]);
    expect(await asA("select name from storage.objects")).toEqual([{ name: `${agentA}/one` }]);
    expect(await admin("select public from storage.buckets")).toEqual([{ public: false }]);
  });
});

describe("messages", () => {
  beforeAll(() => setUp(false));
  beforeEach(async () => {
    await emptyTables();
    await connect(asA, "a");
  });

  const overview = async () => (await asA("select * from conversation_overview order by last_message_at desc"))[0];
  const statuses = async () => (await asA("select status from messages order by sent_at")).map((row) => row.status);
  const status = (facts: object) => ({ type: "status", id: "wamid.out", ref: null, at: "2026-12-22T07:00:00Z", problem: null, ...facts });

  it("agrees with the app on what a phone number is", async () => {
    const samples = [
      "9876543210", "98765 43210", "6000-000-001", "09876543210", "919876543210", "+91 98765-43210", "0091 98765 43210",
      "+91 (0) 98765 43210", "\u202a+91\u00a098765\u201143210\u202c", "+91 22 2345 6789", "+44 7911 123456",
      "+1 (631) 555-1234", "+12345678", "+123456789012345", "+1234567", "+1234567890123456", "+91 98765 4321",
      "+91 98765 432100", "12345", "", "98765 43210 / 98450 12345", "Asha", "5876543210", "022 2345 6789", "+0123456789",
      "९८७६५४३२१०", "98765\u200b43210", "98765\u201443210", "+910987654321", "+9109876543210"
    ];
    for (const typed of samples) {
      const [{ number }] = await asA("select whatsapp_number($1) as number", [typed]);
      expect(number, JSON.stringify(typed)).toBe(whatsAppNumber(typed));
    }
  });

  it("records a repeated delivery once", async () => {
    await deliver("a", [message(), message()]);
    await deliver("a", [message({ body: "Changed" }), message({ id: "wamid.2", at: "2026-12-22T06:05:00Z", body: "Again" })]);
    expect(await asA("select body from messages order by sent_at")).toEqual([{ body: "Hello" }, { body: "Again" }]);
    expect(await overview()).toMatchObject({
      last_message_text: "Again", unread_count: 2, needs_reply: true, client_id: asha, client_name: "Asha", is_linked: false
    });
  });

  it("orders by when things happened, not by when they arrived", async () => {
    await deliver("a", [message({ id: "wamid.2", at: "2026-12-22T08:00:00Z", body: "Later" }), message({ body: "Earlier" })]);
    const row = await overview();
    expect(row.last_message_text).toBe("Later");
    expect((row.last_inbound_at as Date).toISOString()).toBe("2026-12-22T08:00:00.000Z");
  });

  it("does not let a wrong clock keep the 24 hours open", async () => {
    await deliver("a", [message({ at: "2099-01-01T00:00:00Z" })]);
    expect((await overview()).last_inbound_at as Date).toBeInstanceOf(Date);
    expect(((await overview()).last_inbound_at as Date).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it("never moves a status backwards", async () => {
    await deliver("a", [message()]);
    const id = await sendFrom(asA, (await overview()).id, { sent_at: "2026-12-22T06:30:00Z" });
    // Read overtakes the answer to our own request, which then says "sent".
    await deliver("a", [status({ status: "read", ref: id }), status({ status: "delivered" }), status({ status: "sent" })]);
    await asA("update messages set status = 'sent', external_id = 'wamid.out' where id = $1", [id]);
    await deliver("a", [status({ status: "failed", problem: "Late" }), status({ status: "sent" })]);
    expect(await asA("select status, problem, external_id from messages where id = $1", [id])).toEqual([
      { status: "read", problem: null, external_id: "wamid.out" }
    ]);
  });

  it("keeps a failure when a late 'sent' arrives, and settles an unsure message", async () => {
    await deliver("a", [message()]);
    const talk = (await overview()).id;
    const failed = await sendFrom(asA, talk, { external_id: "wamid.out", status: "sent" });
    expect((await overview()).needs_reply).toBe(false);
    await deliver("a", [status({ status: "failed", problem: "Not on WhatsApp" }), status({ status: "sent" })]);
    expect(await asA("select status, problem from messages where id = $1", [failed])).toEqual([
      { status: "failed", problem: "Not on WhatsApp" }
    ]);
    // The client still waits for an answer.
    expect((await overview()).needs_reply).toBe(true);

    const unsure = await sendFrom(asA, talk, { status: "unsure" });
    await deliver("a", [status({ id: "wamid.other", status: "delivered", ref: unsure })]);
    expect(await asA("select status from messages where id = $1", [unsure])).toEqual([{ status: "delivered" }]);
  });

  it("does not let a delivery change a message of another agent or a received one", async () => {
    await connect(asB, "b");
    await deliver("b", [message({ id: "wamid.b" })]);
    const [{ id }] = await asB("select id from conversations");
    const own = await sendFrom(asB, id, { external_id: "wamid.out", status: "sent" });
    await deliver("a", [message(), status({ status: "failed" }), status({ status: "failed", ref: own }), status({ id: "wamid.1", status: "failed" })]);
    expect(await asB("select status from messages where id = $1", [own])).toEqual([{ status: "sent" }]);
    expect(await statuses()).toEqual(["received"]);
  });

  it("marks the reminder as failed when its message fails later", async () => {
    await deliver("a", [message()]);
    const [type] = await asA("insert into insurance_types (name) values ('Motor') returning id");
    const [policy] = await asA("insert into policies (client_id, insurance_type_id) values ($1, $2) returning id", [asha, type.id]);
    const [payment] = await asA("insert into payments (policy_id) values ($1) returning id", [policy.id]);
    const id = await sendFrom(asA, (await overview()).id, { external_id: "wamid.out", status: "sent" });
    await asA("insert into reminder_logs (payment_id, message_id, status) values ($1, $2, 'sent')", [payment.id, id]);

    await deliver("a", [status({ status: "failed", problem: "Not on WhatsApp" })]);
    expect(await asA("select status, provider_response from reminder_logs")).toEqual([
      { status: "failed", provider_response: "Not on WhatsApp" }
    ]);

    // The log outlives the conversation.
    await asA("delete from conversations");
    expect(await asA("select status, message_id from reminder_logs")).toEqual([{ status: "failed", message_id: null }]);
    expect(await asA("select id from messages")).toEqual([]);
  });

  it("knows people by their WhatsApp id when they hide their number", async () => {
    await deliver("a", [message({ id: "wamid.1", phone: null, userId: "IN.1", name: "Hidden" })]);
    await deliver("a", [message({ id: "wamid.2", phone: null, userId: "IN.1", name: "Hidden" })]);
    expect(await asA("select contact_phone, contact_user_id, client_matches from conversation_overview")).toEqual([
      { contact_phone: null, contact_user_id: "IN.1", client_matches: 0 }
    ]);
    // Later the number shows up, for example after the agent wrote to it.
    await deliver("a", [message({ id: "wamid.3", userId: "IN.1" })]);
    expect(await asA("select contact_phone, client_id from conversation_overview")).toEqual([
      { contact_phone: PHONE, client_id: asha }
    ]);
  });

  it("learns the WhatsApp id from the news about a message to a phone number", async () => {
    const [{ id }] = await asA("insert into conversations (contact_phone) values ($1) returning id", [PHONE]);
    await sendFrom(asA, id, { external_id: "wamid.out", status: "sent" });
    await deliver("a", [status({ status: "delivered", userId: "IN.1" }), message({ phone: null, userId: "IN.1" })]);
    expect(await asA("select contact_user_id from conversations")).toEqual([{ contact_user_id: "IN.1" }]);
  });

  it("does not guess between two clients with one number", async () => {
    const [ravi] = await asA("insert into clients (name, phone) values ('Ravi', '+91 98765 43210') returning id");
    await deliver("a", [message()]);
    expect(await overview()).toMatchObject({ client_id: null, client_name: null, client_matches: 2 });
    await asA("update conversations set client_id = $1", [ravi.id]);
    expect(await overview()).toMatchObject({ client_id: ravi.id, client_name: "Ravi", is_linked: true });
    await asA("delete from clients where id = $1", [ravi.id]);
    expect(await overview()).toMatchObject({ client_id: asha, is_linked: false });
  });

  it("applies STOP to every client with that number, until one allows messages again", async () => {
    const [ravi] = await asA("insert into clients (name, phone) values ('Ravi', '09876543210') returning id");
    const answers = async () =>
      Object.fromEntries((await asA("select client_id, allowed from client_permissions")).map((r) => [r.client_id, r.allowed]));
    expect(await answers()).toEqual({});

    await deliver("a", [message({ body: "STOP", allowed: false })]);
    expect(await answers()).toEqual({ [asha]: false, [ravi.id as string]: false });

    await asA("insert into message_permissions (client_id, allowed, source) values ($1, true, 'phone_call')", [asha]);
    expect(await answers()).toEqual({ [asha]: true, [ravi.id as string]: false });

    // An old delivery that arrives late does not undo a newer answer.
    await deliver("a", [message({ id: "wamid.0", at: "2026-12-21T06:00:00Z", body: "STOP", allowed: false })]);
    expect(await answers()).toMatchObject({ [asha]: true });
  });

  it("does not count a message from the agent's own WhatsApp before it is confirmed", async () => {
    const [{ id }] = await asA("insert into conversations (contact_phone) values ($1) returning id", [PHONE]);
    const own = await sendFrom(asA, id, { sent_from: "own_whatsapp", status: "opened" });
    expect(await overview()).toMatchObject({ last_message_at: null });
    await asA("update messages set status = 'reported' where id = $1", [own]);
    expect(await overview()).toMatchObject({ last_message_text: "Hi", needs_reply: false });
  });

  it("keeps the token when only other details change, and forgets everything on disconnect", async () => {
    const read = () => publicKey("select access_token from channel_secrets_for($1, 'key-a')", [address("a")]);
    await connect(asA, "a", null);
    expect(await read()).toEqual([{ access_token: "token-a" }]);
    await deliver("a", [message()]);
    await asA("delete from channel_connections");
    expect(await read()).toEqual([]);
    expect(await admin("select * from channel_secrets")).toEqual([]);
    await expect(deliver("a", [message({ id: "wamid.2" })])).rejects.toThrow("no such connection");
    expect(await statuses()).toEqual(["received"]);
  });

  it("takes a batch of 1,000 in one go", async () => {
    const events = Array.from({ length: 1000 }, (_, i) =>
      message({ id: `wamid.${i}`, phone: `+9198765${String(i % 100).padStart(5, "0")}` })
    );
    await deliver("a", events);
    expect(await asA("select count(*)::int as n from messages")).toEqual([{ n: 1000 }]);
    expect(await asA("select count(*)::int as n from conversations")).toEqual([{ n: 100 }]);
  }, 30_000);

  it("changes its pulse with every change", async () => {
    const pulse = async () => (await asA("select message_pulse() as p"))[0].p as { version: string; unread: number };
    const versions = [await pulse()];
    await deliver("a", [message()]);
    versions.push(await pulse());
    await sendFrom(asA, (await overview()).id, { external_id: "wamid.out", status: "sent" });
    versions.push(await pulse());
    await deliver("a", [status({ status: "delivered" })]);
    versions.push(await pulse());
    expect(new Set(versions.map((v) => v.version)).size).toBe(4);
    expect(versions[3].unread).toBe(1);
  });
});
