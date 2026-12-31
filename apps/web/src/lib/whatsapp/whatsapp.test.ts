// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cut } from "@/lib/text";
import { askMeta, demoUrl, downloadFile, isMetaId } from "./graph";
import { isTokenProblem, plainReason } from "./reasons";
import { decrypt, encrypt, hasServerSecret, isSignedByMeta, isWebhookId, newWebhookId, serverKey, verifyToken } from "./secrets";
import { fillIn } from "@policydesk/shared/template-text";
import { type MetaTemplate, readTemplate, templateContent, whyNotFilledIn } from "./templates";
import { readDelivery } from "./webhook-events";

const secret = (byte: number) => Buffer.alloc(32, byte).toString("base64");

beforeEach(() => vi.stubEnv("POLICYDESK_SECRET_KEY", secret(1)));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("secrets", () => {
  const id = newWebhookId();

  it("come back only with the same server secret, use and connection, and unchanged", () => {
    const stored = encrypt("EAAJB-token", "token", id);
    expect(stored).not.toContain("EAAJB");
    expect(encrypt("EAAJB-token", "token", id)).not.toBe(stored);
    expect(decrypt(stored, "token", id)).toBe("EAAJB-token");

    expect(() => decrypt(stored, "secret", id)).toThrow();
    expect(() => decrypt(stored, "token", newWebhookId())).toThrow();
    const last = stored.at(-3) === "A" ? "B" : "A";
    expect(() => decrypt(stored.slice(0, -3) + last + stored.slice(-2), "token", id)).toThrow();
    vi.stubEnv("POLICYDESK_SECRET_KEY", secret(2));
    expect(() => decrypt(stored, "token", id)).toThrow();
  });

  it("need a real server secret", () => {
    for (const weak of ["", "short", Buffer.alloc(31).toString("base64")]) {
      vi.stubEnv("POLICYDESK_SECRET_KEY", weak);
      expect(hasServerSecret()).toBe(false);
      expect(() => serverKey(id)).toThrow(/POLICYDESK_SECRET_KEY/);
    }
  });

  it("give every connection its own keys", () => {
    const other = newWebhookId();
    expect(isWebhookId(id)).toBe(true);
    expect(isWebhookId("../settings")).toBe(false);
    expect(new Set([serverKey(id), serverKey(other), verifyToken(id), verifyToken(other)]).size).toBe(4);
  });

  it("tell a genuine signature from any other", () => {
    const body = Buffer.from('{"a":"é"}');
    const sign = (key: string, algorithm = "sha256") => `${algorithm}=${createHmac(algorithm, key).update(body).digest("hex")}`;
    expect(isSignedByMeta(body, sign("app"), "app")).toBe(true);
    expect(isSignedByMeta(Buffer.from('{"a":"e"}'), sign("app"), "app")).toBe(false);
    for (const wrong of [sign("other"), sign("app", "sha1"), sign("app").slice(0, -2), "sha256=", "", null]) {
      expect(isSignedByMeta(body, wrong, "app")).toBe(false);
    }
  });
});

describe("a delivery from Meta", () => {
  const delivery = (value: object, field = "messages", number = "111222") => ({
    object: "whatsapp_business_account",
    entry: [{ id: "1", changes: [{ field, value: { metadata: { phone_number_id: number }, ...value } }] }]
  });
  const read = (value: object) => readDelivery(delivery(value), "111222");
  const from = { from: "919876543210", from_user_id: "IN.1", id: "wamid.1", timestamp: "1766383200" };

  it("becomes messages with sender, time and content", () => {
    expect(
      read({
        contacts: [{ profile: { name: "Asha" }, wa_id: "919876543210", user_id: "IN.1" }],
        messages: [
          { ...from, type: "text", text: { body: "STOP" } },
          { ...from, type: "document", document: { id: "55", mime_type: "Application/PDF; x=1", filename: "../rc.pdf", caption: "RC" } },
          { ...from, type: "button", button: { text: "Yes" } },
          { ...from, type: "interactive", interactive: { type: "list_reply", list_reply: { title: "Later" } } }
        ]
      })
    ).toEqual([
      {
        type: "message", id: "wamid.1", phone: "+919876543210", userId: "IN.1", name: "Asha",
        at: "2025-12-22T06:00:00.000Z", direction: "in", kind: "text", body: "STOP", allowed: false, mayMeanStop: false
      },
      expect.objectContaining({ kind: "document", body: "RC", mediaId: "55", mediaType: "application/pdf", mediaName: "../rc.pdf" }),
      expect.objectContaining({ kind: "text", body: "Yes", allowed: null }),
      expect.objectContaining({ kind: "text", body: "Later" })
    ]);
  });

  it("works for someone who hides their number, and for a changed number", () => {
    const [hidden, changed] = read({
      contacts: [{ profile: { name: "Hidden" }, user_id: "IN.9" }],
      messages: [
        { id: "a", from_user_id: "IN.9", timestamp: "1", type: "text", text: { body: "Hi" } },
        { id: "b", from: "919876543210", timestamp: "1", type: "system", system: { body: "Changed", user_id: "IN.3", previous_user_id: "IN.2" } }
      ]
    });
    expect(hidden).toMatchObject({ phone: null, userId: "IN.9", name: "Hidden" });
    expect(changed).toMatchObject({ direction: "note", phone: "+919876543210", userId: "IN.2", body: "Changed" });
  });

  it("never cuts an emoji in half", () => {
    const half = (length: number) => "a".repeat(length - 1) + "😀 and more";
    const [file, failed] = read({
      contacts: [{ profile: { name: half(200) }, wa_id: "919876543210" }],
      messages: [{ ...from, from_user_id: undefined, type: "document", document: { id: "5", filename: half(200) } }],
      statuses: [{ id: "x", status: "failed", errors: [{ code: 5, message: half(300) }] }]
    });
    expect(file).toMatchObject({ name: "a".repeat(199), mediaName: "a".repeat(199) });
    expect(failed).toMatchObject({ problem: `WhatsApp reported a problem: ${"a".repeat(299)}` });
    expect(cut("ab😀", 4)).toBe("ab😀");
  });

  it("becomes statuses with a plain reason", () => {
    const OUR_ID = "00000000-0000-4000-8000-000000000001";
    const status = { id: "wamid.2", timestamp: "1766383200", recipient_id: "919876543210", biz_opaque_callback_data: OUR_ID };
    expect(
      read({
        statuses: [
          { ...status, status: "played" },
          { ...status, status: "failed", errors: [{ code: 131026, title: "Message undeliverable" }] },
          { ...status, status: "warning" }
        ]
      })
    ).toEqual([
      expect.objectContaining({ status: "read", ref: OUR_ID, problem: null }),
      expect.objectContaining({ status: "failed", problem: expect.stringContaining("may not be on WhatsApp") })
    ]);
  });

  it("is read as far as possible when one item makes no sense", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const odd = { ...from, type: "location", location: { latitude: { valueOf: 1, toString: 1 } } };
    expect(read({ messages: [odd, { ...from, type: "text", text: { body: "Hi" } }] })).toMatchObject([{ body: "Hi" }]);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("ignores other numbers, other news, and anything malformed", () => {
    const messages = [{ ...from, type: "text", text: { body: "Hi" } }];
    expect(readDelivery(delivery({ messages }, "messages", "999"), "111222")).toEqual([]);
    expect(readDelivery(delivery({ messages }, "account_update"), "111222")).toEqual([]);
    for (const payload of [null, [], "x", {}, { object: "whatsapp_business_account", entry: {} }, { object: "page", entry: [] }]) {
      expect(readDelivery(payload, "111222")).toEqual([]);
    }
    expect(read({ messages: [null, 5, {}, { id: "x" }, { ...from, group_id: "g" }], statuses: "no" })).toEqual([]);
    expect(read({ messages: [{ ...from, type: "text", text: "no" }] })).toMatchObject([{ body: "" }]);
    expect(read({ messages: [{ ...from, type: "__proto__" }] })).toMatchObject([{ kind: "other" }]);
    expect(read({ messages: [{ ...from, type: "text", text: { body: "a\0b\ud800" } }] })).toMatchObject([{ body: "ab\ufffd" }]);
  });
});

describe("templates", () => {
  const meta: MetaTemplate = {
    name: "payment_reminder_detail", language: "en", status: "APPROVED", category: "UTILITY", parameter_format: "POSITIONAL",
    components: [{ type: "BODY", text: "Hello {{1}}, due: {{2}}. Thank you, {{1}}." }, { type: "FOOTER", text: "Asha Insurance" }]
  };

  it("are filled in on one line, the same for the preview and for Meta", () => {
    const template = readTemplate(meta)!;
    expect(template.gaps).toEqual(["1", "2"]);
    expect(fillIn(template, ["Ravi", ""])).toBe("Hello Ravi, due: {{2}}. Thank you, Ravi.\n\nAsha Insurance");
    expect(templateContent(template, ["Ravi", "₹500\n due  today"]).template).toEqual({
      name: "payment_reminder_detail", language: { code: "en" },
      components: [{ type: "body", parameters: [{ type: "text", text: "Ravi" }, { type: "text", text: "₹500 due today" }] }]
    });
    expect(whyNotFilledIn(template, ["Ravi", " "])).toMatch(/every gap/);
    expect(whyNotFilledIn(template, ["Ravi"])).toMatch(/every gap/);
    expect(whyNotFilledIn(template, "Ravi")).toMatch(/every gap/);
    expect(whyNotFilledIn(template, ["Ravi", "x".repeat(1001)])).toMatch(/too long/);
    expect(whyNotFilledIn(template, ["Ravi", "₹500"])).toBeNull();
  });

  it("can have named gaps", () => {
    const template = readTemplate({ ...meta, parameter_format: "NAMED", components: [{ type: "body", text: "Hi {{client_name}}" }] })!;
    expect(templateContent(template, ["Ravi"]).template.components[0].parameters).toEqual([
      { type: "text", parameter_name: "client_name", text: "Ravi" }
    ]);
  });

  it.each<[string, Partial<MetaTemplate>]>([
    ["not approved", { status: "PENDING" }],
    ["marketing", { category: "MARKETING" }],
    ["with a picture", { components: [{ type: "HEADER", format: "IMAGE" }, ...meta.components!] }],
    ["with a gap in the heading", { components: [{ type: "HEADER", format: "TEXT", text: "{{1}}" }, ...meta.components!] }],
    ["with a gap in a link", { components: [...meta.components!, { type: "BUTTONS", buttons: [{ type: "URL", url: "https://x.test/{{1}}" }] }] }],
    ["without text", { components: [] }]
  ])("are left out when they are %s", (_, change) => {
    expect(readTemplate({ ...meta, ...change })).toBeNull();
  });
});

describe("requests to Meta", () => {
  it("accept only plain numbers as ids", () => {
    expect(isMetaId("106540352242922")).toBe(true);
    for (const id of ["", "1065/../me", "106540352242922?x", "me", "1234"]) expect(isMetaId(id)).toBe(false);
  });

  it("send the token only to Meta's own file servers", async () => {
    const asked: string[] = [];
    let url = "https://lookaside.fbsbx.com/file";
    vi.stubGlobal("fetch", async (address: string) => {
      asked.push(address);
      return address.startsWith("https://graph.") ? Response.json({ url, file_size: 3 }) : new Response("abc");
    });
    expect(await downloadFile("t", "555", 100)).toMatchObject({ ok: true });
    expect(await downloadFile("t", "555", 2)).toMatchObject({ ok: false, reason: expect.stringContaining("larger") });

    asked.length = 0;
    for (url of ["https://evil.test/", "http://lookaside.fbsbx.com/", "https://fbsbx.com.evil.test/", "https://notfbsbx.com/"]) {
      expect(await downloadFile("t", "555", 100)).toMatchObject({ ok: false });
    }
    expect(asked.every((address) => address.startsWith("https://graph.facebook.com/v27.0/555"))).toBe(true);
  });

  it("stop reading a file that is larger than announced", async () => {
    vi.stubGlobal("fetch", async (address: string) =>
      address.startsWith("https://graph.") ? Response.json({ url: "https://lookaside.fbsbx.com/f", file_size: 1 }) : new Response("x".repeat(500)));
    expect(await downloadFile("t", "555", 100)).toMatchObject({ ok: false, reason: expect.stringContaining("larger") });
  });

  it("use the stand-in only on this computer", () => {
    vi.stubEnv("WHATSAPP_DEMO_URL", "http://localhost:3200/");
    expect(demoUrl()).toBe("http://localhost:3200");
    for (const elsewhere of ["https://evil.test", "http://localhost.evil.test"]) {
      vi.stubEnv("WHATSAPP_DEMO_URL", elsewhere);
      expect(demoUrl).toThrow(/this computer/);
    }
  });

  it.each<[string, () => Response, object]>([
    ["Meta's own refusal", () => Response.json({ error: { code: 190, message: "expired" } }, { status: 401 }), { mayHaveArrived: false, isTokenProblem: true, canRetry: false }],
    ["Meta being busy", () => Response.json({ error: { code: 130429 } }, { status: 429 }), { mayHaveArrived: false, canRetry: true }],
    ["a gateway that gave up", () => new Response("<html>", { status: 504 }), { mayHaveArrived: true, canRetry: false }],
    ["a page instead of an answer", () => new Response("<html>"), { mayHaveArrived: true, canRetry: false }],
    ["a server that is out of order", () => new Response("", { status: 503 }), { mayHaveArrived: true, canRetry: false }],
    ["a server that turned it away", () => new Response("", { status: 429 }), { mayHaveArrived: false, canRetry: true }],
    ["a failure at Meta", () => Response.json({ error: { code: 131000 } }, { status: 500 }), { mayHaveArrived: true, canRetry: false }],
    ["a failure at Meta that names the reason", () => Response.json({ error: { code: 131042 } }, { status: 500 }), { mayHaveArrived: false, canRetry: false }],
    ["Meta being busy, sent as a failure", () => Response.json({ error: { code: 130429 } }, { status: 500 }), { mayHaveArrived: false, canRetry: true }]
  ])("understand %s", async (_, answer, expected) => {
    vi.stubGlobal("fetch", async () => answer());
    expect(await askMeta("t", "x")).toMatchObject({ ok: false, ...expected });
  });
});

it("explains errors in plain words and recognises a refused token", () => {
  expect(plainReason(131047)).toMatch(/24 hours/);
  expect(plainReason(999, "Odd")).toBe("WhatsApp reported a problem: Odd");
  expect([190, 0, 10, 200, 299].every(isTokenProblem)).toBe(true);
  expect([131026, 300, undefined].some(isTokenProblem)).toBe(false);
});
