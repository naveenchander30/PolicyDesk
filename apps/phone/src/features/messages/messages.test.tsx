import { act, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { answer, functions, openApp, openTab, pass, press, sentWith, tables, type, useTestApp } from "@/features/test-app";

const NUMBER = "n1";
const CHAT = "11111111-1111-4111-8111-111111111111";
const talk = (facts = {}) => ({
  id: CHAT, contact_phone: "+919876543210", contact_name: "asha k", last_message_at: "2026-12-22T19:40:00Z",
  last_message_text: "Did you get it?", last_message_direction: "in", last_inbound_at: "2026-12-22T19:40:00Z", last_inbound_to: NUMBER,
  unread_count: 1, needs_reply: true, client_id: "c1", client_name: "Asha Rao", ...facts,
});
const message = (id: string, facts = {}) => ({
  id, conversation_id: CHAT, direction: "in", kind: "text", body: "Did you get it?", status: "received", problem: null, media_id: null,
  media_type: null, media_name: null, sent_at: "2026-12-22T19:40:00Z", created_at: "2026-12-22T19:40:00Z", ...facts,
});
const template = { name: "payment_reminder_detail", language: "en", header: "", body: "Hello {{1}}, please pay {{2}}. Thank you.", footer: "", gaps: ["1", "2"], isNamed: false };

/** What the web app was asked, oldest first. */
let asked: { path: string; method?: string; token?: string; body: Record<string, unknown> }[];
let web: Record<string, () => Response>;
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

describe("messages", () => {
  useTestApp();

  beforeEach(() => {
    asked = [];
    web = { "/api/messages/files": () => json({}), "/api/messages/send": () => json({ status: "sent" }) };
    answer();
    const database = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      if (url.origin !== "https://desk.example") return database(input, init);
      const headers = new Headers(init?.headers);
      asked.push({ path: url.pathname, method: init?.method, token: headers.get("Authorization") ?? undefined, body: init?.body ? JSON.parse(String(init.body)) : {} });
      return web[url.pathname]();
    };
    tables.channel_connections = [{ channel: "whatsapp", external_id: NUMBER }];
    tables.conversation_overview = [talk()];
    tables.conversations = [{ id: CHAT, unread_count: 1 }];
    tables.conversation_permissions = [];
    tables.message_permissions = [];
    tables.messages = [message("m1")];
    tables.clients = [{ id: "c1", name: "Asha Rao", phone: "98765 43210", policies: [] }];
  });

  const requests = (path: string) => asked.filter((request) => request.path === path);

  async function openChat() {
    await openApp();
    await press(/^Messages/);
    await press(/Asha Rao/);
  }

  it("shows the conversations, and marks one as read when it is opened", async () => {
    await openApp();
    await press(/^Messages/);
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(screen.getByLabelText("1 unread")).toBeTruthy();

    await press(/Asha Rao/);
    expect(screen.getAllByText("Did you get it?").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1:10 am").length).toBeGreaterThan(0);
    expect(tables.conversations[0].unread_count).toBe(0);
  });

  it("shows who writes, with everything that WhatsApp says about them", async () => {
    await openChat();
    await press("Asha Rao, +91 98765 43210");
    expect(screen.getByText(/asha k/)).toBeTruthy();
    expect(screen.getByText(/Last wrote/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Call" })).toBeTruthy();
    await press("Open client");
    expect(screen.getByText("Phone: 98765 43210")).toBeTruthy();
  });

  it("sends a message through the web app, as the agent who is signed in", async () => {
    await openChat();
    type("Message", " Yes, thank you ");
    tables.messages.push(message("m2", { direction: "out", status: "sent", body: "Yes, thank you", sent_at: "2026-12-22T20:00:05Z" }));
    await press("Send");

    expect(requests("/api/messages/send")).toMatchObject([
      { method: "POST", token: "Bearer access", body: { conversationId: CHAT, text: "Yes, thank you" } },
    ]);
    expect(screen.getByLabelText("Message").props.value).toBe("");
    expect(screen.getByLabelText("Sent")).toBeTruthy();
  });

  it("keeps the text when it was not sent, and sends it with the same id after a lost answer", async () => {
    web["/api/messages/send"] = () => {
      throw new TypeError("Network request failed");
    };
    await openChat();
    type("Message", "Yes");
    await press("Send");
    expect(screen.getByText(/goes out only once/)).toBeTruthy();
    expect(screen.getByLabelText("Message").props.value).toBe("Yes");

    web["/api/messages/send"] = () => json({ status: "sent" });
    await press("Send");
    const [first, second] = requests("/api/messages/send");
    expect(second.body.id).toBe(first.body.id);
  });

  it("shows what arrives while the chat is open", async () => {
    let pulse = "1";
    functions.message_pulse = () => ({ version: pulse, unread: 0, chat: pulse });
    await openChat();
    await pass(6);
    tables.messages.push(message("m2", { body: "Hello?", sent_at: "2026-12-22T20:00:05Z" }));
    pulse = "2";
    await pass(6);
    expect(screen.getByText("Hello?")).toBeTruthy();
  });

  it("offers only an approved message after 24 hours, and asks once how the client agreed", async () => {
    tables.conversation_overview = [talk({ last_inbound_at: "2026-12-20T00:00:00Z" })];
    web["/api/messages/templates"] = () => json({ templates: [template] });
    await openChat();
    expect(screen.queryByLabelText("Message")).toBeNull();

    await press("Choose a message");
    expect(screen.getByLabelText("Text 1").props.value).toBe("Asha Rao");
    type("Text 2", "₹500 for Motor");
    expect(screen.getByText("Hello Asha Rao, please pay ₹500 for Motor. Thank you.")).toBeTruthy();
    await press("Send");
    expect(screen.getByText(/Choose how the client agreed/)).toBeTruthy();
    expect(requests("/api/messages/send")).toEqual([]);

    await press(/^How did the client agree/);
    await press("On a call");
    await press("Send");
    expect(sentWith("POST").map(({ table, body }) => [table, body])).toEqual([
      ["message_permissions", { client_id: "c1", allowed: true, source: "phone_call", note: null }],
    ]);
    expect(requests("/api/messages/send")).toMatchObject([
      { body: { conversationId: CHAT, template: { name: template.name, language: "en", values: ["Asha Rao", "₹500 for Motor"] } } },
    ]);
  });

  it("sends nothing to a client who asked for that", async () => {
    tables.conversation_overview = [talk({ last_inbound_at: null })];
    tables.conversation_permissions = [{ conversation_id: CHAT, allowed: false }];
    web["/api/messages/templates"] = () => json({ templates: [template] });
    await openChat();
    await press("Choose a message");
    expect(screen.getByText("This client asked not to be messaged")).toBeTruthy();
  });

  it("starts a chat from the client's page", async () => {
    web["/api/messages/conversations"] = () => json({ id: CHAT });
    await openApp();
    await openTab("Clients");
    await press(/Asha Rao/);
    await press("Message");
    expect(requests("/api/messages/conversations")).toMatchObject([{ body: { clientId: "c1" } }]);
    expect(screen.getByText("Did you get it?")).toBeTruthy();
  });

  it("says how to begin when no number is connected", async () => {
    tables.channel_connections = [];
    tables.conversation_overview = [];
    await openApp();
    await press(/^Messages/);
    expect(screen.getByText("No WhatsApp Business number is connected")).toBeTruthy();
  });

  if (process.env.EXPO_OS === "android") {
    describe("notifications", () => {
      const address = "phone-address";
      beforeEach(() => {
        jest.mocked(Notifications.getDevicePushTokenAsync).mockResolvedValue({ type: "android", data: address });
        web["/api/settings/notifications"] = () => json({ id: "d1" });
      });
      afterEach(() => {
        jest.mocked(Notifications.getDevicePushTokenAsync).mockRejectedValue(new Error("No Firebase"));
        jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: true } as never);
      });

      it("are turned on at the start, and off when signing out", async () => {
        await openApp();
        expect(requests("/api/settings/notifications")).toMatchObject([{ method: "POST", body: { kind: "android", endpoint: address } }]);

        web["/api/settings/notifications"] = () => new Response(null, { status: 204 });
        await press("Sign out");
        expect(requests("/api/settings/notifications")[1]).toMatchObject({ method: "DELETE", body: { endpoint: address } });
        expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalled();
      });

      it("show the way to Android's settings when they are not allowed", async () => {
        jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: false } as never);
        await openApp();
        expect(requests("/api/settings/notifications")).toEqual([]);
        expect(screen.getByRole("button", { name: "Allow notifications" })).toBeTruthy();
      });

      it("open the chat that they are about", async () => {
        await openApp();
        const [open] = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls.at(-1)!;
        act(() => open({ notification: { request: { content: { data: { url: `/messages/${CHAT}` } } } } } as never));
        await pass(1);
        expect(screen.getByText("Did you get it?")).toBeTruthy();
        expect(screen.getByLabelText("Message")).toBeTruthy();
      });
    });
  }
});
