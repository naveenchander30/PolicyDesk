import { screen } from "@testing-library/react-native";
import { goBack, openApp, openTab, pickDay, press, sentWith, tables, type, useTestApp } from "@/features/test-app";

describe("moving between screens", () => {
  useTestApp();

  beforeEach(() => {
    const policy = {
      id: "p1",
      client_id: "c1",
      insurance_type_id: "t1",
      policy_number: "POL-1",
      premium_amount: 12000,
      signed_on: null,
      expires_on: null,
      status: "active",
      insurance_types: { name: "Motor" },
      clients: { name: "Asha" },
      payments: [],
    };
    tables.clients = [{ id: "c1", name: "Asha", phone: "98765 43210", email: null, notes: null, policies: [policy] }];
    tables.policies = [policy];
    tables.insurance_types = [{ id: "t1", name: "Motor" }];
  });

  it("goes from a client to a policy to a new payment, and back the same way", async () => {
    await openApp();
    await openTab("Clients");
    await press("Asha");
    expect(screen.getByText("Phone: 98765 43210")).toBeTruthy();

    await press("Motor POL-1");
    expect(screen.getByText("Policy POL-1")).toBeTruthy();

    await press("Add Payment");
    expect(screen.getByLabelText("Policy: Asha - Motor POL-1")).toBeTruthy();
    type("Amount due (₹)", "12000");
    await pickDay("Due date", "2027-01-15");
    await press("Create Payment");
    expect(sentWith("POST")[0].body).toMatchObject({ policy_id: "p1", amount_due: 12000 });

    // Saving returned to the policy.
    expect(screen.queryByText("Create Payment")).toBeNull();
    expect(screen.getByText("Policy POL-1")).toBeTruthy();

    await goBack();
    expect(screen.queryByText("Policy POL-1")).toBeNull();
    expect(screen.getByText("Phone: 98765 43210")).toBeTruthy();

    await goBack();
    expect(screen.queryByText("Phone: 98765 43210")).toBeNull();
    expect(screen.getByPlaceholderText("Search clients")).toBeTruthy();
  });

  it("adds a policy for the client whose page is open", async () => {
    await openApp();
    await openTab("Clients");
    await press("Asha");
    await press("Add Policy");
    expect(screen.getByLabelText("Client: Asha")).toBeTruthy();
  });

  it("opens the right screen from each chip on the dashboard", async () => {
    await openApp();
    await press("Add Client");
    expect(screen.getByLabelText("Phone")).toBeTruthy();
    await goBack();

    await press("Record Payment");
    expect(screen.getByText("Create Payment")).toBeTruthy();
    await goBack();

    await press("View Policies");
    expect(screen.getByText("Motor POL-1, premium ₹12,000")).toBeTruthy();
  });
});
