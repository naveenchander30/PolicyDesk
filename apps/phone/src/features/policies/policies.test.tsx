import { screen } from "@testing-library/react-native";
import { FlatList } from "react-native";
import { breakDown, openApp, openTab, press, repair, sentWith, tables, type, useTestApp } from "../test-app";
import { AMOUNT_HELP } from "@policydesk/shared/money";

const policy = (other = {}) => ({
  id: "p1",
  client_id: "c1",
  insurance_type_id: "t1",
  policy_number: "POL-1",
  premium_amount: 12000,
  signed_on: "2025-12-15",
  expires_on: "2026-12-14",
  status: "inactive",
  created_at: "2025-12-15T00:00:00Z",
  insurance_types: { name: "Motor" },
  clients: { name: "Asha" },
  payments: [],
  ...other,
});

async function openPolicies() {
  await openApp();
  await openTab("Policies");
}

async function openPolicy() {
  await openPolicies();
  await press("Asha");
}

describe("policies", () => {
  useTestApp();

  beforeEach(() => {
    tables.clients = [{ id: "c1", name: "Asha", phone: "98765 43210", created_at: "2025-12-01" }];
    tables.insurance_types = [{ id: "t1", name: "Motor" }, { id: "t2", name: "Health" }];
  });

  it("asks for a client and an insurance type before it saves", async () => {
    await openPolicies();
    await press("Add policy");
    await press("Create policy");
    expect(screen.getByText("Choose a client.")).toBeTruthy();
    await press(/^Client: /);
    await press("Asha");
    await press("Create policy");
    expect(screen.getByText("Choose an insurance type.")).toBeTruthy();
    expect(sentWith("POST")).toEqual([]);
  });

  it("refuses an unclear premium, and saves a policy without premium and dates", async () => {
    await openPolicies();
    await press("Add policy");
    await press(/^Client: /);
    await press("Asha");
    await press(/^Insurance type: /);
    await press("Health");
    type("Premium (₹)", "-75");
    await press("Create policy");
    expect(screen.getAllByText(AMOUNT_HELP).length).toBeGreaterThan(0);
    expect(sentWith("POST")).toEqual([]);

    type("Premium (₹)", "");
    await press("Create policy");
    expect(sentWith("POST")[0]).toMatchObject({
      table: "policies",
      body: {
        client_id: "c1",
        insurance_type_id: "t2",
        premium_amount: null,
        signed_on: null,
        expires_on: null,
        status: "active",
      },
    });
    expect(screen.getByText("Health (no number), premium —")).toBeTruthy();
  });

  it("clears the expiry date in the database and leaves the rest as it was", async () => {
    tables.policies = [policy()];
    await openPolicy();
    expect(screen.getByText("Expires: 14 Dec 2026")).toBeTruthy();
    await press("Edit");
    await press("Clear");
    // Both dates can be cleared; the expiry date is the last one.
    expect(screen.getByLabelText("Signed on: 15 Dec 2025")).toBeTruthy();
    await press("Save changes");
    expect(sentWith("PATCH")[0].body).toEqual({
      client_id: "c1",
      insurance_type_id: "t1",
      policy_number: "POL-1",
      premium_amount: 12000,
      frequency: null,
      due_date: null,
      starts_on: null,
      signed_on: "2025-12-15",
      expires_on: null,
      last_premium_on: null,
      auto_instalments: false,
      grace_days: null,
      status: "inactive",
    });
    expect(screen.getByText("Expires: —")).toBeTruthy();
  });

  it("shows and saves a policy that was made without a premium", async () => {
    tables.policies = [policy({ premium_amount: null, signed_on: null, expires_on: null, policy_number: null })];
    await openPolicies();
    expect(screen.getByText("Motor (no number), premium —")).toBeTruthy();
    await press("Asha");
    expect(screen.getByText("Premium: —")).toBeTruthy();
    expect(screen.queryByText(/null|undefined|NaN/)).toBeNull();
    await press("Edit");
    await press("Save changes");
    expect(sentWith("PATCH")[0].body).toMatchObject({ premium_amount: null, signed_on: null, expires_on: null });
  });

  it("marks a payment as paid on the policy page, and undoes it", async () => {
    const payment = { id: "y1", status: "pending", amount_due: 12000, amount_paid: 0, paid_on: null, due_date: "2026-12-15" };
    tables.payments = [payment];
    tables.policies = [policy({ payments: [payment] })];
    await openPolicy();
    await press("Mark paid");
    expect(screen.getByText("Paid 23 Dec 2026")).toBeTruthy();
    expect(sentWith("PATCH")[0].body).toEqual({ status: "paid", amount_paid: 12000, paid_on: "2026-12-23" });
    await press("Undo");
    expect(screen.getByText("Due 15 Dec 2026")).toBeTruthy();
    expect(payment).toMatchObject({ status: "pending", amount_paid: 0, paid_on: null });
  });

  it("lists every policy when there are more than 1,000", async () => {
    tables.policies = Array.from({ length: 1000 }, (_, i) => policy({ id: `p${i}` })).concat(policy({ id: "oldest", created_at: "2020-01-01" }));
    await openPolicies();
    const { data } = screen.UNSAFE_getByType(FlatList).props;
    expect(data).toHaveLength(1001);
    expect(data.at(-1).id).toBe("oldest");
  });

  it.each(["policies", "insurance_types"])("shows why a page could not load its %s", async (table) => {
    await openPolicies();
    breakDown(`GET ${table}`);
    await (table === "policies" ? openTab("Today").then(() => openTab("Policies")) : press("Add policy"));
    expect(screen.getAllByText("The database is being repaired.").length).toBeGreaterThan(0);
    expect(screen.queryByText("There are no insurance types yet. Add them in the PolicyDesk web app.")).toBeNull();

    repair();
    await press("Try again");
    expect(screen.queryByText("The database is being repaired.")).toBeNull();
  });
});
