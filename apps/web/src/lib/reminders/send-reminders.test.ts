// @vitest-environment node
import { AuthRetryableFetchError, createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/reminders/send/route";
import type { ReminderPayment } from "./reminder-rules";

// The route, the rules and the Supabase library are the real ones. Only the
// network is replaced: `payments` and `logs` are the database, and `messages` is
// what reached WhatsApp.
const supabase = createClient("http://database.test", "public-key", {
  auth: { persistSession: false, autoRefreshToken: false }
});

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => supabase
}));

type Log = { id: string; payment_id: string; destination_phone: string; status: string; created_at: string };

let payments: Omit<ReminderPayment, "reminder_logs">[];
let logs: Log[];
let messages: { to: string; values: string[]; logged: string[] }[];
let whatsApp: () => Response;
let brokenRequest: string;

async function network(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);

  if (request.url === "https://graph.facebook.com/v22.0/phone-id/messages") {
    const { to, template } = await request.json();
    messages.push({
      to,
      values: template.components[0].parameters.map((parameter: { text: string }) => parameter.text),
      logged: logs.filter((log) => log.destination_phone === to).map((log) => log.status)
    });
    return whatsApp();
  }

  if (`${request.method} ${url.pathname}` === brokenRequest) {
    return Response.json({ message: "The database is down." }, { status: 500 });
  }

  switch (`${request.method} ${url.pathname}`) {
    case "GET /rest/v1/payments": {
      const start = Number(url.searchParams.get("offset"));
      const page = payments.slice(start, start + 1000);
      return Response.json(
        page.map((payment) => ({
          ...payment,
          reminder_logs: logs.filter((log) => log.payment_id === payment.id).slice(-1)
        })),
        { headers: { "content-range": `${start}-${start + page.length - 1}/${payments.length}` } }
      );
    }
    case "POST /rest/v1/reminder_logs": {
      const rows: Log[] = await request.json();
      if (rows.some((row) => logs.some((log) => log.id === row.id))) {
        return Response.json({ code: "23505", message: "duplicate key value" }, { status: 409 });
      }
      logs.push(...rows.map((row) => ({ ...row, created_at: new Date().toISOString() })));
      return new Response(null, { status: 201 });
    }
    case "PATCH /rest/v1/reminder_logs": {
      const ids = url.searchParams.get("id");
      const changes = await request.json();
      logs.filter((log) => ids?.includes(log.id)).forEach((log) => Object.assign(log, changes));
      return new Response(null, { status: 204 });
    }
    default:
      throw new Error(`Unexpected request: ${request.method} ${request.url}`);
  }
}

function payment(client: string, phone: string, policyNumber: string, due_date = "2026-12-10") {
  return {
    id: `payment-${policyNumber}`,
    status: "pending",
    due_date,
    amount_due: 12000,
    amount_paid: 0,
    policies: {
      policy_number: policyNumber,
      status: "active",
      insurance_types: { name: "Motor" },
      clients: { id: client.toLowerCase(), name: client, phone }
    }
  };
}

const accepted = () => Response.json({ messages: [{ id: "wamid.1" }] });

/** Presses the button on a dashboard that shows these clients. */
async function press(...clientIds: string[]) {
  let isDone = false;
  const response = POST(
    new Request("http://app.test/api/reminders/send", { method: "POST", body: JSON.stringify({ clientIds }) })
  ).finally(() => {
    isDone = true;
  });
  // Skips the waits between two tries.
  while (!isDone) await vi.advanceTimersByTimeAsync(1000);
  return (await response).json();
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-22T06:00:00Z") });
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "phone-id");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token");
  vi.stubGlobal("fetch", network);
  vi.spyOn(supabase.auth, "getClaims").mockResolvedValue({ data: { claims: {} }, error: null } as never);
  payments = [
    payment("Asha", "98765 43210", "POL-1"),
    payment("Asha", "98765 43210", "POL-6", "2026-12-01"),
    payment("Ravi", "+91 98450 12345", "LIC-22"),
    payment("Meena", "9876501234", "POL-3")
  ];
  logs = [];
  messages = [];
  whatsApp = accepted;
  brokenRequest = "";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sending reminders", () => {
  it("messages the clients who were shown and are still due, and records it", async () => {
    // Meena became due after the list was shown, and John has paid since.
    expect(await press("asha", "ravi", "john")).toEqual({ sent: 2, failed: [], skipped: 1 });

    expect(messages).toHaveLength(2);
    expect(messages).toContainEqual({
      to: "+919876543210",
      values: ["Asha", "Motor policy POL-6: ₹12,000 due 1 Dec 2026; Motor policy POL-1: ₹12,000 due 10 Dec 2026"],
      logged: ["pending", "pending"]
    });
    expect(messages).toContainEqual({
      to: "+919845012345",
      values: ["Ravi", "Motor policy LIC-22: ₹12,000 due 10 Dec 2026"],
      logged: ["pending"]
    });
    expect(logs.map(({ payment_id }) => payment_id).sort()).toEqual(["payment-LIC-22", "payment-POL-1", "payment-POL-6"]);
    for (const log of logs) {
      expect(log).toMatchObject({
        template_name: "payment_reminder_detail",
        status: "sent",
        provider_message_id: "wamid.1",
        sent_at: expect.stringContaining("2026-12-22T")
      });
    }
  });

  it("messages nobody twice, whether pressed in two tabs at once or again later", async () => {
    const [one, two] = await Promise.all([press("asha", "ravi"), press("asha", "ravi")]);
    expect(one.sent + two.sent).toBe(2);
    expect(one.skipped + two.skipped).toBe(2);

    expect(await press("asha", "ravi")).toEqual({ sent: 0, failed: [], skipped: 2 });
    expect(messages.map((message) => message.to).sort()).toEqual(["+919845012345", "+919876543210"]);
  });

  it.each<[string, () => Response, number, RegExp]>([
    ["is out of order", () => new Response("<html>", { status: 503 }), 3, /error 503/],
    [
      "is too busy",
      () => Response.json({ error: { message: "(#130429) Rate limit hit" } }, { status: 429 }),
      3,
      /Rate limit hit/
    ],
    [
      "cannot be reached",
      () => { throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }); },
      3,
      /could not be reached/
    ],
    [
      "refuses the message",
      () =>
        Response.json(
          { error: { message: "(#132001) Template error", error_data: { details: "The template does not exist in en." } } },
          { status: 400 }
        ),
      1,
      /The template does not exist in en\./
    ]
  ])("when WhatsApp %s, tries again only if that can help", async (_, answer, tries, reason) => {
    whatsApp = answer;

    expect(await press("ravi")).toEqual({
      sent: 0,
      failed: [{ clientName: "Ravi", reason: expect.stringMatching(reason) }],
      skipped: 0
    });
    expect(messages).toHaveLength(tries);
    expect(logs).toEqual([expect.objectContaining({ status: "failed", provider_response: expect.any(String) })]);

    // A reminder that did not go out can be sent as soon as the cause is gone.
    whatsApp = accepted;
    expect(await press("ravi")).toMatchObject({ sent: 1 });
    expect(logs.map((log) => log.status)).toEqual(["failed", "sent"]);
  });

  it.each<[string, () => Response]>([
    ["does not answer in time", () => { throw new DOMException("timeout", "TimeoutError"); }],
    [
      "loses the connection",
      () => { throw new TypeError("fetch failed", { cause: { code: "UND_ERR_SOCKET" } }); }
    ]
  ])("does not message a client again when WhatsApp %s, because the message may have arrived", async (_, answer) => {
    whatsApp = answer;
    expect(await press("ravi")).toEqual({
      sent: 0,
      failed: [{ clientName: "Ravi", reason: expect.stringContaining("may still have arrived") }],
      skipped: 0
    });

    whatsApp = accepted;
    expect(await press("ravi")).toEqual({ sent: 0, failed: [], skipped: 1 });
    expect(messages).toHaveLength(1);
    expect(logs).toEqual([expect.objectContaining({ status: "pending", provider_response: expect.any(String) })]);
  });

  it("counts a message that got through on the second try as sent", async () => {
    const answers = [() => new Response(null, { status: 500 }), accepted];
    whatsApp = () => answers.shift()!();

    expect(await press("ravi")).toEqual({ sent: 1, failed: [], skipped: 0 });
    expect(messages).toHaveLength(2);
  });

  it("sends nothing that cannot be recorded", async () => {
    brokenRequest = "POST /rest/v1/reminder_logs";

    expect(await press("ravi")).toEqual({
      sent: 0,
      failed: [{ clientName: "Ravi", reason: expect.stringContaining("The database is down.") }],
      skipped: 0
    });
    expect(messages).toEqual([]);
  });

  it("does not message a client again when the result could not be recorded", async () => {
    brokenRequest = "PATCH /rest/v1/reminder_logs";
    expect(await press("ravi")).toMatchObject({ sent: 1 });

    brokenRequest = "";
    expect(await press("ravi")).toMatchObject({ sent: 0, skipped: 1 });
    expect(messages).toHaveLength(1);
  });

  it("finds clients beyond the first 1,000 payments", async () => {
    payments = Array.from({ length: 1000 }, (_, i) => payment("Asha", "98765 43210", `A-${i}`));
    payments.push(payment("Ravi", "+91 98450 12345", "LIC-22"));

    expect(await press("ravi")).toMatchObject({ sent: 1 });
  });

  it("is refused without a signed-in agent, a WhatsApp account or a list of clients", async () => {
    const send = (body: string) => POST(new Request("http://app.test/", { method: "POST", body }));
    const list = JSON.stringify({ clientIds: ["ravi"] });

    expect((await send("{}")).status).toBe(400);

    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", " ");
    const notConfigured = await send(list);
    expect(notConfigured.status).toBe(503);
    expect((await notConfigured.json()).error).toMatch(/WhatsApp is not set up/);

    vi.mocked(supabase.auth.getClaims).mockResolvedValue({ data: null, error: null });
    const signedOut = await send(list);
    expect(signedOut.status).toBe(401);
    expect((await signedOut.json()).error).toMatch(/Sign in again/);

    const unreachable = new AuthRetryableFetchError("fetch failed", 0);
    vi.mocked(supabase.auth.getClaims).mockResolvedValue({ data: null, error: unreachable });
    const notChecked = await send(list);
    expect(notChecked.status).toBe(503);
    expect((await notChecked.json()).error).toMatch(/could not reach the server/i);

    expect(messages).toEqual([]);
  });

  it("says why when the list cannot be worked out", async () => {
    brokenRequest = "GET /rest/v1/payments";

    expect(await press("ravi")).toEqual({ error: "Nothing was sent. The database is down." });
    expect(messages).toEqual([]);
  });
});
