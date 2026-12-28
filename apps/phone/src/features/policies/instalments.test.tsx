import { fireEvent, screen } from "@testing-library/react-native";
import { Linking } from "react-native";
import {
  breakDown, functions, openApp, openTab, pass, pickDay, press, repair, sent, sentWith, tables, type, useTestApp,
} from "../test-app";

const policy = (other = {}) => ({
  id: "p1", client_id: "c1", insurance_type_id: "t1", policy_number: "POL-1", premium_amount: 1000, frequency: "monthly",
  due_date: "2026-12-05", starts_on: null, signed_on: null, expires_on: "2027-01-10", last_premium_on: null,
  auto_instalments: true, grace_days: null, status: "active", insurance_types: { name: "Life", category: "life" },
  clients: { name: "Asha" }, payments: [], ...other,
});

const nothing = { added: [], removed: [], changed: [], counted: [], next_day: null };
const asked = () => sentWith("RPC").filter(({ table }) => table === "preview_instalments");
const turn = (label: string, value: boolean) => fireEvent(screen.getByLabelText(label), "valueChange", value);

async function openPolicy() {
  await openApp();
  await openTab("Policies");
  await press("Asha");
}

describe("instalments", () => {
  useTestApp();

  beforeEach(() => {
    tables.clients = [{ id: "c1", name: "Asha", phone: "98765 43210" }];
    tables.insurance_types = [{ id: "t1", name: "Life", category: "life" }];
    tables.policies = [policy()];
  });

  it("creates payments only when asked to, and shows first which ones", async () => {
    functions.preview_instalments = () => ({
      ...nothing,
      added: [{ due_date: "2026-12-05", amount_due: 1000 }, { due_date: "2027-01-05", amount_due: 1000 }],
      counted: [{ due_date: "2027-01-08", amount_due: 1000 }],
      next_day: "2027-03-05",
    });
    await openApp();
    await openTab("Policies");
    await press("Add policy");
    // Android calls it `on`.
    const { on, value = on } = screen.getByLabelText("Create the payments for me").props;
    expect(value).toBe(false);
    await press(/^Client: /);
    await press("Asha");
    await press(/^Insurance type: /);
    await press("Life");
    type("Premium (₹)", "1,000");
    await press(/^Frequency: /);
    await press("Monthly");
    expect(asked()).toEqual([]);

    turn("Create the payments for me", true);
    await press("Create policy");
    expect(screen.getByText("Enter the day the first instalment is due.")).toBeTruthy();
    expect(sentWith("POST")).toEqual([]);

    await pickDay("First instalment due", "2026-12-05");
    await pass(1);
    expect(asked().at(-1)?.body).toMatchObject({ p_policy: { client_id: "c1", insurance_type_id: "t1", due_date: "2026-12-05" } });
    expect(screen.getByText("Adds 2 payments: ₹1,000 due 5 Dec 2026 and 5 Jan 2027.")).toBeTruthy();
    await press("Create policy");
    expect(sentWith("POST")[0].body).toMatchObject({ auto_instalments: true, due_date: "2026-12-05", frequency: "monthly" });
  });

  it("asks what a change would do, and says so in words", async () => {
    functions.preview_instalments = () => ({
      ...nothing,
      added: ["2026-12-05", "2027-01-05"].map((due_date) => ({ due_date, amount_due: 1000 })),
      counted: [{ due_date: "2027-01-08", amount_due: 1000 }],
      next_day: "2027-03-05",
    });
    await openPolicy();
    await press("Edit");
    await pass(1);
    expect(asked().at(-1)?.body).toMatchObject({ p_policy: { id: "p1", premium_amount: 1000, due_date: "2026-12-05", auto_instalments: true } });
    expect(screen.getByText("Adds 2 payments: ₹1,000 due 5 Dec 2026 and 5 Jan 2027.")).toBeTruthy();
    expect(screen.getByText("Your payment due 8 Jan 2027 counts as one of them.")).toBeTruthy();
    expect(screen.getByText("The next one is due 5 Mar 2027.")).toBeTruthy();
    expect(screen.getByText("One of them is already overdue. If it was paid, choose a later first day.")).toBeTruthy();

    functions.preview_instalments = () => ({ ...nothing, removed: [{ due_date: "2027-01-05", amount_due: 1000 }] });
    turn("Create the payments for me", false);
    expect(screen.queryByText(/^Adds/)).toBeNull();
    await pass(1);
    expect(screen.getByText("Removes 1 payment not paid yet: ₹1,000 due 5 Jan 2027.")).toBeTruthy();

    await press("Save changes");
    expect(sentWith("PATCH")[0].body).toMatchObject({ auto_instalments: false, frequency: "monthly", policy_number: "POL-1" });
  });

  it("says why there is no preview, and still saves", async () => {
    functions.preview_instalments = () => nothing;
    breakDown("RPC preview_instalments");
    await openPolicy();
    await press("Edit");
    await pass(1);
    expect(screen.getByText("The database is being repaired.")).toBeTruthy();
    expect(screen.queryByText("No payment changes.")).toBeNull();
    await press("Save changes");
    expect(sentWith("PATCH")).toHaveLength(1);
  });

  it("knows the usual days to pay late, and takes the agent's own number", async () => {
    functions.preview_instalments = () => nothing;
    await openPolicy();
    await press("Edit");
    expect(screen.getByLabelText("Days to pay late")).toHaveProp("placeholder", "15");
    type("Days to pay late", "7.5");
    await press("Save changes");
    expect(screen.getByText("Enter the days to pay late as a number, like 30.")).toBeTruthy();
    type("Days to pay late", "0");
    await press("Save changes");
    expect(sentWith("PATCH")[0].body).toMatchObject({ grace_days: 0 });
  });

  it("creates what is due once when the app opens, before it reads payments", async () => {
    await openApp();
    const first = sent.findIndex(({ table }) => table === "payments");
    expect(sent.findIndex(({ table }) => table === "ensure_instalments")).toBeLessThan(first);
    await openTab("Clients");
    await openTab("Today");
    expect(sentWith("RPC").filter(({ table }) => table === "ensure_instalments")).toHaveLength(1);
  });

  it("opens Today also when no instalments could be created, and says that payments may be missing", async () => {
    breakDown("RPC ensure_instalments");
    await openApp();
    const PROBLEM = "New instalments could not be created. Payments may be missing here.";
    expect(screen.getByText(PROBLEM)).toBeTruthy();
    expect(screen.getByText("Active policies")).toBeTruthy();
    repair();
    await press("Try again");
    expect(screen.queryByText(PROBLEM)).toBeNull();
  });
});

describe("days to pay late", () => {
  useTestApp();

  const HELP = "These are the usual rules in India, and no promise of cover. The policy document and the insurer decide.";
  const late = { id: "y1", policy_id: "p1", status: "pending", amount_due: 1000, amount_paid: 0, paid_on: null, due_date: "2026-12-16" };

  beforeEach(() => {
    const full = policy({ payments: [late] });
    tables.clients = [{ id: "c1", name: "Asha", phone: "98765 43210", policies: [full] }];
    tables.policies = [full];
    tables.payments = [{ ...late, policies: { ...full, clients: { id: "c1", name: "Asha" } } }];
  });

  it("is a guide on Today, on the client and on the policy, always with its limits", async () => {
    await openApp();
    expect(screen.getByText("8 days left to pay late")).toBeTruthy();
    expect(screen.getByText(`The days left are a guide. ${HELP}`)).toBeTruthy();

    const FULL = "Usually 8 days left to pay, until 31 Dec 2026.";
    await openTab("Policies");
    await press("Asha");
    expect(screen.getByText(FULL)).toBeTruthy();
    expect(screen.getAllByText(HELP).length).toBeGreaterThan(0);

    await openTab("Clients");
    await press("Asha");
    expect(screen.getByText(FULL)).toBeTruthy();
  });

  it("says nothing when no payment is late", async () => {
    late.due_date = "2026-12-24";
    await openApp();
    expect(screen.queryByText(/pay late/)).toBeNull();
    expect(screen.queryByText(/no promise of cover/)).toBeNull();
    late.due_date = "2026-12-16";
  });
});

describe("policies that end", () => {
  useTestApp();

  const renewal = (policy_id: string, client_name: string, expires_on: string, client_phone = "98765 43210") => ({
    policy_id, client_name, expires_on, client_phone, client_id: "c1", policy_number: "POL-1", premium_amount: 1000,
    insurance_type: "Life",
  });

  beforeEach(() => {
    tables.clients = [{ id: "c1", name: "Asha", phone: "98765 43210" }];
    tables.insurance_types = [{ id: "t1", name: "Life", category: "life" }];
    tables.policies = [policy()];
    functions.open_renewals = () => [renewal("p2", "Bela", "2026-12-20", "none"), renewal("p1", "Asha", "2027-01-10")];
    functions.preview_instalments = () => nothing;
  });

  it("are announced on Today, which leads to their list", async () => {
    await openApp();
    expect(screen.getByText("1 policy ends soon, on 10 Jan 2027. 1 ended without a renewal.")).toBeTruthy();
    expect(sentWith("RPC").at(-1)?.body).toEqual({ p_from: "2026-09-24", p_until: "2027-02-06" });
    await press("Renewals");
    expect(screen.getByText("Ends on 10 Jan 2027")).toBeTruthy();
    expect(screen.getByText("Ended on 20 Dec 2026")).toBeTruthy();
  });

  it("do not keep Today closed when they cannot be loaded, and never look like none", async () => {
    breakDown("RPC open_renewals");
    await openApp();
    expect(screen.getByText("Could not look for policies that end.")).toBeTruthy();
    expect(screen.getByText("Active policies")).toBeTruthy();
    await openTab("Policies");
    await press("Ending");
    expect(screen.queryByText("No policy ends in the next 45 days.")).toBeNull();
    repair();
    functions.open_renewals = () => [];
    await press("Try again");
    expect(screen.getByText("No policy ends in the next 45 days.")).toBeTruthy();
  });

  async function openRenewal(client: string) {
    await openApp();
    await openTab("Policies");
    await press("Ending");
    await press(`Renew Life POL-1 of ${client}`);
  }

  it("get a ready message, only when the client has a number for WhatsApp", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    await openRenewal("Asha");
    await press("Ask on WhatsApp");
    const [url] = openURL.mock.lastCall!;
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(decodeURIComponent(url)).toContain("Hello Asha, your Life policy POL-1 ends on 10 Jan 2027.");

    await press("Renew Life POL-1 of Bela");
    expect(screen.getByText("Not renewing")).toBeTruthy();
    expect(screen.queryByText("Ask on WhatsApp")).toBeNull();
  });

  it("are followed by a new policy that starts the day after", async () => {
    await openRenewal("Asha");
    await press("New policy");
    expect(screen.getByText("Follows Life POL-1, until 10 Jan 2027.")).toBeTruthy();
    expect(screen.getByLabelText("Policy number")).toHaveProp("value", "");
    type("Policy number", "POL-2");
    await press("Create policy");
    expect(sentWith("POST")[0].body).toMatchObject({
      renews_policy_id: "p1", policy_number: "POL-2", starts_on: "2027-01-11", due_date: "2027-01-11", expires_on: null,
      premium_amount: 1000, auto_instalments: true, status: "active",
    });
    expect(screen.getByText("Ends on 10 Jan 2027")).toBeTruthy();
  });

  it("leave the list when the client does not renew, and come back with Undo", async () => {
    await openRenewal("Asha");
    await press("Not renewing");
    expect(sentWith("PATCH")[0]).toMatchObject({
      params: { id: "eq.p1", expires_on: "eq.2027-01-10" },
      body: { renewal_closed_for: "2027-01-10" },
    });
    expect(screen.getByText("Asha does not renew Life POL-1.")).toBeTruthy();
    await press("Undo");
    expect(sentWith("PATCH")[1].body).toEqual({ renewal_closed_for: null });
    expect(screen.getByText("Life POL-1 of Asha is on the list again.")).toBeTruthy();
  });
});
