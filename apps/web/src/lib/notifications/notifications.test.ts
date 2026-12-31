// @vitest-environment node

// The routes and a real Postgres. Only the push service is made up: it reads what the browser would decrypt.

import { createDecipheriv, createECDH, generateKeyPairSync, hkdfSync, randomBytes } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as connect } from "@/app/api/settings/whatsapp/route";
import { DELETE as turnOff, POST as turnOn } from "@/app/api/settings/notifications/route";
import { createVisitorSupabaseClient } from "@/lib/supabase/visitor";
import { verifyToken } from "@/lib/whatsapp/secrets";
import { APP, ask, connectionForm, startChatApp } from "@/test/chat-app";
import { isDaytime } from "./morning";
import { tellAboutPayments } from "./notify";

vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => app.session }));
vi.mock("@/lib/supabase/token", async (original) => ({ ...(await original<object>()), createTokenSupabaseClient: () => app.session }));
const app = await startChatApp();
afterAll(() => app.db.close());

const browser = createECDH("prime256v1");
browser.generateKeys();
const secret = randomBytes(16);
const endpoint = "https://fcm.googleapis.com/fcm/send/one";
const subscription = { endpoint, keys: { p256dh: browser.getPublicKey("base64url"), auth: secret.toString("base64url") } };

let shown: Record<string, string>[];
let answers: () => Response;

function read(body: Buffer) {
  const [salt, sender, content] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)];
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), browser.getPublicKey(), sender]);
  const shared = Buffer.from(hkdfSync("sha256", browser.computeSecret(sender), secret, info, 32));
  const part = (name: string, size: number) => Buffer.from(hkdfSync("sha256", shared, salt, `Content-Encoding: ${name}\0`, size));
  const decipher = createDecipheriv("aes-128-gcm", part("aes128gcm", 16), part("nonce", 12));
  decipher.setAuthTag(content.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(content.subarray(0, -16)), decipher.final()]).subarray(0, -1).toString());
}

beforeEach(async () => {
  await app.db.exec("truncate notification_devices");
  await app.reset();
  shown = [];
  answers = () => new Response(null, { status: 201 });
  app.push = async (request) => {
    shown.push(read(Buffer.from(await request.arrayBuffer())));
    return answers();
  };
  await connect(ask("POST", connectionForm));
  const [{ webhook_id }] = await app.asA("select webhook_id from channel_connections");
  await app.standIn.setWebhook(`${APP}/api/webhooks/whatsapp/${webhook_id}`, verifyToken(webhook_id as string));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const devices = () => app.asA("select address from notification_devices");
const write = (text: string) => app.standIn.writeAs({ from: "919876543210", name: "Asha", text });

it("tells a browser about a new message, by the name of the client", async () => {
  expect((await turnOn(ask("POST", subscription))).status).toBe(200);
  expect(shown).toMatchObject([{ title: "Notifications are on" }]);

  await write("Did you get my payment?");
  const [{ id }] = await app.asA("select id from conversations");
  expect(shown[1]).toEqual({ title: "Asha", body: "Did you get my payment?", url: `/messages/${id}`, tag: id });
});

it("adds nothing when the browser cannot be reached", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  answers = () => new Response(null, { status: 500 });
  expect((await turnOn(ask("POST", subscription))).status).toBe(502);
  expect(await devices()).toEqual([]);
});

it.each([{}, { ...subscription, endpoint: "https://internal.example.test/a" }, { endpoint }])("refuses %o", async (body) => {
  expect((await turnOn(ask("POST", body))).status).toBe(422);
  expect(shown).toEqual([]);
});

it("forgets a browser that is gone, and still records the message", async () => {
  await turnOn(ask("POST", subscription));
  answers = () => new Response(null, { status: 410 });
  await write("Hello");
  expect(await devices()).toEqual([]);
  expect(await app.asA("select body from messages")).toEqual([{ body: "Hello" }]);
});

it("is quiet again once it is turned off", async () => {
  await turnOn(ask("POST", subscription));
  expect((await turnOff(ask("DELETE", { endpoint }))).status).toBe(204);
  await write("Hello");
  expect(shown).toHaveLength(1);
});

it("tells about payments once a day", async () => {
  await turnOn(ask("POST", subscription));
  const [{ id: type }] = await app.asA("insert into insurance_types (name) values ('Motor') returning id");
  const [{ id: policy }] = await app.asA(
    "insert into policies (client_id, insurance_type_id, policy_number, premium_amount, frequency) select id, $1, 'P-1', 100, 'yearly' from clients returning id",
    [type]
  );
  await app.asA("insert into payments (policy_id, amount_due, due_date, status) values ($1, 100, india_today(), 'pending'), ($1, 100, india_today() - 2, 'pending')", [policy]);
  await app.asA("update notification_devices set payments_on = india_today() - 1");

  await tellAboutPayments(createVisitorSupabaseClient());
  await tellAboutPayments(createVisitorSupabaseClient());
  expect(shown.slice(1)).toEqual([{ title: "1 payment due today", body: "1 payment late. Open Today to see them.", url: "/today", tag: "payments" }]);
});

describe("the Android app", () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  const phone = { kind: "android", endpoint: `phone:${"a".repeat(140)}` };
  /** The phone sends its token and no cookies, and it is no page of this site. */
  const fromPhone = (method: string, body: object) =>
    new Request(`${APP}/api/settings/notifications`, { method, headers: { Authorization: "Bearer a" }, body: JSON.stringify(body) });

  beforeEach(() => {
    vi.stubEnv("POLICYDESK_FIREBASE_KEY", Buffer.from(JSON.stringify({ project_id: "my-project", client_email: "server@example.test", private_key: privateKey })).toString("base64"));
    app.push = async (request) => {
      if (request.url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "google-token", expires_in: 3600 });
      expect(request.url).toBe("https://fcm.googleapis.com/v1/projects/my-project/messages:send");
      expect(request.headers.get("Authorization")).toBe("Bearer google-token");
      const { message } = await request.json();
      expect(message.token).toBe(phone.endpoint);
      shown.push({ ...message.notification, ...message.data, tag: message.android.notification.tag });
      return answers();
    };
  });

  it("hears that there is a message, but Google learns neither the client nor the text", async () => {
    expect((await turnOn(fromPhone("POST", phone))).status).toBe(200);
    await write("Did you get my payment?");
    const [{ id }] = await app.asA("select id from conversations");
    expect(shown).toEqual([
      { title: "Notifications are on", body: "You will hear about new messages, and each morning about payments.", url: "/today", tag: "welcome" },
      { title: "New WhatsApp message", body: "Open PolicyDesk to read it.", url: `/messages/${id}`, tag: id }
    ]);
  });

  it("is welcomed once, though it comes back at every start", async () => {
    await turnOn(fromPhone("POST", phone));
    expect((await turnOn(fromPhone("POST", phone))).status).toBe(200);
    expect(shown).toHaveLength(1);
    expect(await devices()).toHaveLength(1);
  });

  it("is forgotten when it signs out, or when the app is gone", async () => {
    await turnOn(fromPhone("POST", phone));
    expect((await turnOff(fromPhone("DELETE", { endpoint: phone.endpoint }))).status).toBe(204);
    expect(await devices()).toEqual([]);

    await turnOn(fromPhone("POST", phone));
    answers = () => new Response(null, { status: 404 });
    await write("Hello");
    expect(await devices()).toEqual([]);
  });

  it.each(["", "not a key"])("is refused when the server's key is %j", async (key) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("POLICYDESK_FIREBASE_KEY", key);
    expect((await turnOn(fromPhone("POST", phone))).status).toBe(422);
    expect(await devices()).toEqual([]);
  });
});

it.each([["2026-12-31T03:29:00Z", false], ["2026-12-31T03:30:00Z", true], ["2026-12-31T14:29:00Z", true], ["2026-12-31T14:30:00Z", false]])(
  "at %s it is a time to tell about payments: %s",
  (moment, isRight) => expect(isDaytime(new Date(moment))).toBe(isRight)
);
