// @vitest-environment node

// The real migration files in a real Postgres: who is told about what, and how often.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Run } from "./project";
import { address, hash, message, startMessages } from "./message-project";

const { db, publicKey, asA, asB, connect, deliver, startOver } = await startMessages({ open: false });
afterAll(() => db.close());

const KEY = "key-of-the-server";
const ADDRESS = "https://push.example.test/one";

const addDevice = async (run: Run, facts: { key?: string; address?: string } = {}) =>
  (await run(
    "insert into notification_devices (kind, address, server_key_hash) values ('web', $1, sha256(convert_to($2, 'utf8'))) returning id",
    [facts.address ?? ADDRESS, facts.key ?? KEY]
  ))[0].id as string;
const takeMessages = async (ids: string[], key = "key-a") =>
  (await publicKey("select take_new_messages($1, $2, $3) as news", [address("a"), key, JSON.stringify(ids)]))[0].news as Record<"messages" | "devices", object[]>;
const takePayments = async (key = KEY) => (await publicKey("select take_due_payments($1) as news", [key]))[0].news;

beforeEach(async () => {
  await db.exec("truncate notification_devices");
  await startOver();
  await connect(asA, "a");
});

describe("new messages", () => {
  it("tells the agent's own devices once, however often WhatsApp repeats the delivery", async () => {
    const device = await addDevice(asA);
    await addDevice(asB);
    await deliver("a", [message()]);

    expect(await takeMessages(["wamid.1"])).toMatchObject({
      messages: [{ client_name: "Asha", kind: "text", body: "Hello" }],
      devices: [{ id: device, kind: "web", address: ADDRESS }]
    });
    await deliver("a", [message()]);
    expect(await takeMessages(["wamid.1"])).toEqual({ messages: [], devices: [] });
  });

  it("answers only to the key of the connection", async () => {
    await expect(takeMessages(["wamid.1"], "another key")).rejects.toThrow("There is no such connection.");
    expect(hash("key-a")).not.toBe(hash("another key"));
  });
});

describe("payments", () => {
  beforeEach(async () => {
    const [{ id: type }] = await asA("insert into insurance_types (name) values ('Motor') returning id");
    const [{ id: policy }] = await asA(
      "insert into policies (client_id, insurance_type_id, policy_number, premium_amount, frequency) select id, $1, 'P-1', 100, 'yearly' from clients returning id",
      [type]
    );
    for (const days of [-3, -1, 0, 1]) {
      await asA("insert into payments (policy_id, amount_due, due_date, status) values ($1, 100, india_today() + $2::int, 'pending')", [policy, days]);
    }
  });

  it("are told once a day, from the day after a device was added", async () => {
    const device = await addDevice(asA);
    expect(await takePayments()).toEqual([]);

    await asA("update notification_devices set payments_on = india_today() - 1");
    expect(await takePayments("another key")).toEqual([]);
    expect(await takePayments()).toMatchObject([{ today: 1, late: 2, devices: [{ id: device }] }]);
    expect(await takePayments()).toEqual([]);
  });

  it("say nothing to an agent without any", async () => {
    await addDevice(asB);
    await asB("update notification_devices set payments_on = india_today() - 1");
    expect(await takePayments()).toEqual([]);
  });
});

it("a device is forgotten only by the server it belongs to", async () => {
  const device = await addDevice(asA);
  await publicKey("select forget_device($1, $2)", ["another key", device]);
  expect(await asA("select id from notification_devices")).toEqual([{ id: device }]);
  await publicKey("select forget_device($1, $2)", [KEY, device]);
  expect(await asA("select id from notification_devices")).toEqual([]);
});
