// @vitest-environment node

// The real migration files in a real Postgres: how messages are recorded.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { whatsAppNumber } from "../../apps/web/src/lib/phone";
import { address, message, PHONE, startMessages } from "./message-project";

const { db, publicKey, asA, asB, admin, connect, deliver, sendFrom, startOver } = await startMessages({ open: false });
afterAll(() => db.close());

let asha: string;

describe("messages", () => {
  beforeEach(async () => {
    asha = await startOver();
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

  describe("a STOP", () => {
    const OTHER = "+918888888888";
    const allowed = async (id: string = asha) =>
      (await asA("select allowed from client_permissions where client_id = $1", [id]))[0]?.allowed;
    const chatAllowed = async () => (await asA("select allowed from conversation_permissions"))[0]?.allowed;
    const agree = (at: string) =>
      asA("insert into message_permissions (client_id, allowed, source, recorded_at) values ($1, true, 'in_person', $2)", [asha, at]);
    const stop = (facts: object = {}) => deliver("a", [message({ body: "STOP", allowed: false, ...facts })]);

    it("from an unknown number counts for the client it is linked to", async () => {
      await agree("2026-12-21T06:00:00Z");
      await stop({ phone: OTHER });
      expect(await allowed()).toBe(true);
      expect(await chatAllowed()).toBe(false);
      await asA("update conversations set client_id = $1", [asha]);
      expect(await allowed()).toBe(false);

      // It also outlives the conversation, and does not beat a later answer.
      await asA("delete from conversations");
      expect(await allowed()).toBe(false);
      await agree("2026-12-23T06:00:00Z");
      expect(await allowed()).toBe(true);
    });

    it("counts for the chat it came from, also when the client is known by another number", async () => {
      await deliver("a", [message({ phone: OTHER })]);
      await asA("update conversations set client_id = $1", [asha]);
      await agree("2026-12-22T06:01:00Z");
      expect(await chatAllowed()).toBe(true);
      await stop({ id: "wamid.2", phone: OTHER, at: "2026-12-22T06:05:00Z" });
      expect([await chatAllowed(), await allowed()]).toEqual([false, false]);
    });

    it("stays when the client's number is changed", async () => {
      const [ravi] = await asA("insert into clients (name, phone) values ('Ravi', '09876543210') returning id");
      await stop();
      await asA("update clients set phone = '88888 88888'");
      expect(await allowed()).toBe(false);
      expect(await allowed(ravi.id as string)).toBe(false);
    });

    it("from someone who hid their number counts once the number is known", async () => {
      await agree("2026-12-21T06:00:00Z");
      await stop({ phone: null, userId: "IN.1" });
      expect(await allowed()).toBe(true);
      await deliver("a", [message({ id: "wamid.2", userId: "IN.1", at: "2026-12-22T06:05:00Z" })]);
      expect(await allowed()).toBe(false);
    });

    it("is carried over to a client, but permission never is", async () => {
      await deliver("a", [message({ phone: OTHER, body: "START", allowed: true })]);
      await asA("update conversations set client_id = $1", [asha]);
      await asA("update conversations set client_id = null");
      expect(await allowed()).toBeUndefined();
    });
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

  it("remembers a wrong signature until a right one arrives", async () => {
    const state = async () => (await asA("select problem, webhook_confirmed_at, last_event_at from channel_connections"))[0];
    await deliver("a", [{ type: "refused" }, { type: "confirmed" }]);
    expect(await state()).toMatchObject({
      problem: expect.stringContaining("app secret"), webhook_confirmed_at: expect.any(Date), last_event_at: null
    });
    await deliver("a", [message()]);
    expect(await state()).toMatchObject({ problem: null, last_event_at: expect.any(Date) });
  });

  it("takes a batch of 1,000 in one go", async () => {
    const events = Array.from({ length: 1000 }, (_, i) =>
      message({ id: `wamid.${i}`, phone: `+9198765${String(i % 100).padStart(5, "0")}` })
    );
    await deliver("a", events);
    expect(await asA("select count(*)::int as n from messages")).toEqual([{ n: 1000 }]);
    expect(await asA("select count(*)::int as n from conversations")).toEqual([{ n: 100 }]);
  }, 30_000);

  it("asks for the list again only when the list changed", async () => {
    await deliver("a", [message()]);
    const talk = (await overview()).id;
    const pulse = async (id: unknown = talk) =>
      (await asA("select message_pulse($1) as p", [id]))[0].p as { version: string; unread: number; chat: string | null };

    const first = await pulse();
    expect(first.unread).toBe(1);
    const id = await sendFrom(asA, talk, { external_id: "wamid.out", status: "sent" });
    const sent = await pulse();
    expect(sent.version).not.toBe(first.version);

    await deliver("a", [status({ status: "delivered" })]);
    const delivered = await pulse();
    expect(delivered.version).toBe(sent.version);
    expect(delivered.chat).not.toBe(sent.chat);
    expect((await pulse(null)).chat).toBeNull();

    await asA("update messages set file_saved = true where id = $1", [id]);
    expect(await pulse()).toEqual(delivered);

    const failing = await sendFrom(asA, talk, { status: "sent" });
    const before = await pulse();
    await asA("update messages set status = 'failed' where id = $1", [failing]);
    expect((await pulse()).version).not.toBe(before.version);
  });

  it("stays fast with 1,000 clients who all write", async () => {
    await asA(`insert into clients (name, phone) select 'Client ' || i, '98' || lpad(i::text, 8, '0') from generate_series(1, 1000) i`);
    await asA(
      `insert into conversations (contact_phone, last_message_at)
       select '+9198' || lpad(i::text, 8, '0'), now() - i * interval '1 minute' from generate_series(1, 1000) i`
    );
    await asA(
      `insert into message_permissions (contact_phone, allowed, source)
       select '+9198' || lpad(i::text, 8, '0'), true, 'client_message' from generate_series(1, 1000) i`
    );
    await db.exec("analyze");
    const [{ id: last }] = await asA("select id from clients where name = 'Client 1000'");
    const start = performance.now();
    expect(await asA("select * from conversation_overview order by last_message_at desc nulls last limit 50")).toHaveLength(50);
    expect(await asA("select count(*)::int as n from conversation_overview where client_name ilike '%client 77%'")).toEqual([{ n: 11 }]);
    expect(await asA("select client_name from conversation_overview where client_id = $1", [last])).toEqual([{ client_name: "Client 1000" }]);
    expect(await asA("select count(*)::int as n from client_permissions")).toEqual([{ n: 1000 }]);
    // Well under a second. Without the index it takes over a minute.
    expect(performance.now() - start).toBeLessThan(3000);
  }, 120_000);
});
