import { createClient } from "@supabase/supabase-js";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, dayInIndia, formatDate } from "@policydesk/shared/dates";
import { ReminderCard } from "./reminder-card";
import { ReminderLine } from "./reminder-line";

const refresh = vi.fn();
const supabase = createClient("http://database.test", "public-key", {
  auth: { persistSession: false, autoRefreshToken: false }
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh })
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => supabase
}));

const yesterday = addDays(dayInIndia(), -1);

function payment(client: string, phone: string) {
  return {
    id: `payment-of-${client}`,
    status: "pending",
    due_date: yesterday,
    amount_due: 12000,
    amount_paid: 0,
    policies: {
      policy_number: "POL-1",
      status: "active",
      insurance_types: { name: "Motor" },
      clients: { id: client.toLowerCase(), name: client, phone }
    },
    reminder_logs: []
  };
}

let answerFromDatabase: () => Response;
let isConnected: boolean;
let problem: string | null;
let permissions: { client_id: string; allowed: boolean }[];
const answerFromRoute = vi.fn<(body: string) => Promise<Response>>();

async function network(input: string | URL | Request, init?: RequestInit) {
  if (input === "/api/reminders/send") return answerFromRoute(String(init?.body));
  const url = new Request(input, init).url;
  if (url.includes("/channel_connections")) return Response.json(isConnected ? [{ id: "connection", problem }] : []);
  if (url.includes("/client_permissions")) return Response.json(permissions);
  return answerFromDatabase();
}

beforeEach(() => {
  isConnected = true;
  problem = null;
  permissions = ["asha", "ravi", "john"].map((client_id) => ({ client_id, allowed: true }));
  vi.stubGlobal("fetch", network);
  refresh.mockReset();
  answerFromRoute.mockReset();
  answerFromDatabase = () =>
    Response.json([payment("Asha", "98765 43210"), payment("Ravi", "9845012345"), payment("John", "12345")]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ReminderCard", () => {
  it("shows who would be told what, and sends to exactly those clients", async () => {
    let respond: (response: Response) => void = () => {};
    answerFromRoute.mockReturnValue(new Promise((resolve) => { respond = resolve; }));
    render(await ReminderCard());

    const [due, notPossible] = screen.getAllByRole("list");
    expect(within(due).getAllByRole("listitem").map((item) => item.textContent!.split("Message")[0])).toEqual([
      `Asha +919876543210Motor policy POL-1: ₹12,000 due ${formatDate(yesterday)}`,
      `Ravi +919845012345Motor policy POL-1: ₹12,000 due ${formatDate(yesterday)}`
    ]);
    expect(within(notPossible).getByRole("link", { name: "John" })).toHaveAttribute("href", "/clients/john");
    expect(notPossible).toHaveTextContent('"12345" is not a number WhatsApp can use');
    expect(answerFromRoute).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Send 2 reminders" }));
    expect(answerFromRoute).toHaveBeenCalledExactlyOnceWith('{"clientIds":["asha","ravi"]}');
    expect(screen.getByRole("button", { name: "Sending..." })).toBeDisabled();

    respond(Response.json({ sent: 1, failed: [{ clientName: "Ravi", reason: "WhatsApp could not be reached." }], skipped: 0 }));
    expect(await screen.findByText("Sent 1 reminder.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 reminder could not be sent:RaviWhatsApp could not be reached.");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("says so when the clients on the list were already reminded from another tab", async () => {
    answerFromRoute.mockResolvedValue(Response.json({ sent: 0, failed: [], skipped: 2 }));
    render(await ReminderCard());
    await userEvent.click(screen.getByRole("button", { name: "Send 2 reminders" }));

    expect(await screen.findByText("Nothing was sent.")).toBeInTheDocument();
    expect(screen.getByText(/2 clients skipped/)).toBeInTheDocument();
  });

  it.each([
    [
      "refuses",
      async () => Response.json({ error: "Your session has ended. Sign in again." }, { status: 401 }),
      "Your session has ended. Sign in again."
    ],
    [
      "is replaced by an error page",
      async () => new Response("<html>", { status: 504 }),
      "The server did not answer. Some reminders may have gone out. You can send again: nobody gets a second message."
    ],
    [
      "cannot be reached",
      async () => {
        throw new TypeError("Failed to fetch");
      },
      "The connection was lost. Some reminders may have gone out. You can send again: nobody gets a second message."
    ]
  ])("shows only the reason when the server %s", async (_, answer, reason) => {
    answerFromRoute.mockImplementation(answer);
    render(await ReminderCard());
    await userEvent.click(screen.getByRole("button", { name: "Send 2 reminders" }));

    await screen.findByText(reason);
    expect(screen.getByRole("status").textContent).toBe(reason);
    expect(screen.getByRole("button", { name: "Send 2 reminders" })).toBeEnabled();
  });

  it("offers the agent's own WhatsApp when no number is connected", async () => {
    isConnected = false;
    render(await ReminderCard());

    expect(screen.getByRole("link", { name: "connect a WhatsApp Business number" })).toHaveAttribute("href", "/settings");
    expect(screen.getByRole("button", { name: "Message Asha on WhatsApp" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Send/ })).not.toBeInTheDocument();
  });

  it("keeps clients without a recorded permission out of the reminders", async () => {
    permissions = [{ client_id: "asha", allowed: true }];
    render(await ReminderCard());

    expect(screen.getByRole("button", { name: "Send 1 reminder" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Permission not recorded" })).toBeInTheDocument();
    expect(screen.getByText("Record permission for 1 client")).toBeInTheDocument();
  });

  it("shows 50 clients at a time, and sends only to those it shows", async () => {
    const many = Array.from({ length: 120 }, (_, i) => `Client ${String(i + 1).padStart(3, "0")}`);
    permissions = many.slice(0, 60).map((name) => ({ client_id: name.toLowerCase(), allowed: true }));
    answerFromDatabase = () => Response.json(many.map((name) => payment(name, "98765 43210")));
    answerFromRoute.mockResolvedValue(Response.json({ sent: 10, failed: [], skipped: 0 }));
    render(await ReminderCard({ ready: 2, permission: 99 }));

    const [ready, permission] = screen.getAllByRole("list");
    expect(within(ready).getAllByRole("listitem")).toHaveLength(10);
    expect(within(permission).getAllByRole("listitem")).toHaveLength(10);
    // Paging one list leaves the other where it is.
    const pages = screen.getByRole("navigation", { name: "Pages of Ready to send" });
    expect(within(pages).getByRole("link", { name: "‹ Prev" })).toHaveAttribute("href", "/reminders?ready=1&permission=2&other=1");

    await userEvent.click(screen.getByRole("button", { name: "Send 10 reminders" }));
    expect(JSON.parse(answerFromRoute.mock.calls[0][0]).clientIds).toEqual(many.slice(50, 60).map((name) => name.toLowerCase()));
    expect(screen.getByText("Record permission for 10 clients")).toBeInTheDocument();
  });

  it("says so when nobody is due", async () => {
    answerFromDatabase = () => Response.json([]);
    render(await ReminderCard());

    expect(screen.getByText("Nobody needs a reminder right now.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows why the list could not be loaded, and offers to try again", async () => {
    answerFromDatabase = () => Response.json({ message: "fetch failed" }, { status: 500 });
    render(await ReminderCard());

    expect(screen.getByRole("alert")).toHaveTextContent(/could not work out who needs a reminder/i);
    expect(screen.queryByText(/nobody/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe("ReminderLine", () => {
  it("counts who can be reminded and who cannot, and leads to the list", async () => {
    permissions = [{ client_id: "asha", allowed: true }];
    problem = "WhatsApp refused the access token.";
    render(await ReminderLine());

    expect(screen.getByText(/can be reminded/).parentElement).toHaveTextContent(
      "1 client can be reminded. 1 client must agree to messages first. 1 client cannot be messaged."
    );
    expect(screen.getByRole("alert")).toHaveTextContent("WhatsApp refused the access token.");
    expect(screen.getByRole("link", { name: "Review reminders" })).toHaveAttribute("href", "/reminders");
    // The names belong to the list, not to Today.
    expect(screen.queryByText("Asha")).not.toBeInTheDocument();
  });

  it("has no button when nobody is due", async () => {
    answerFromDatabase = () => Response.json([]);
    render(await ReminderLine());
    expect(screen.getByText("Nobody needs a reminder right now.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows why it could not be worked out", async () => {
    answerFromDatabase = () => Response.json({ message: "fetch failed" }, { status: 500 });
    render(await ReminderLine());
    expect(screen.getByRole("alert")).toHaveTextContent(/could not work out who needs a reminder/i);
    expect(screen.getByRole("link", { name: "Try again" })).toBeInTheDocument();
  });
});
