import { fireEvent, screen } from "@testing-library/react-native";
import { FlatList } from "react-native";
import {
  answer, answerAfter, breakDown, neverAnswer, openApp, openTab, pass, press, repair, sent, sentWith, tables, type, useTestApp,
} from "../test-app";

const asha = () => ({
  id: "c1",
  name: "Asha Patel",
  phone: "98765 43210",
  email: "asha@example.com",
  notes: "Pays by UPI",
  created_at: "2026-12-01T00:00:00Z",
  policies: [
    {
      id: "p1",
      policy_number: "POL-1",
      premium_amount: 12000,
      status: "active",
      insurance_types: { name: "Motor" },
      payments: [
        { status: "pending", amount_due: 12000, amount_paid: 2000 },
        { status: "paid", amount_due: 12000, amount_paid: 12000 },
      ],
    },
    {
      id: "p2",
      policy_number: null,
      premium_amount: null,
      status: "inactive",
      insurance_types: { name: "Health" },
      payments: [{ status: "paid", amount_due: 5000, amount_paid: 4000 }],
    },
  ],
});

async function openClients() {
  await openApp();
  await openTab("Clients");
}

describe("clients", () => {
  useTestApp();

  it("asks for a name and a phone number before it saves", async () => {
    await openClients();
    await press("Add client");
    await press("Create client");
    expect(screen.getByText("Name is required.")).toBeTruthy();
    type("Name", " Jane Doe ");
    await press("Create client");
    expect(screen.getByText("Phone is required.")).toBeTruthy();
    expect(sentWith("POST")).toEqual([]);
  });

  it("adds a client and goes back to the list, which shows it", async () => {
    await openClients();
    await press("Add client");
    type("Name", " Jane Doe ");
    type("Phone", "98111 22334");
    type("Email", "jane@example.com");
    await press("Create client");
    expect(sentWith("POST")[0]).toMatchObject({
      table: "clients",
      body: { name: "Jane Doe", phone: "98111 22334", email: "jane@example.com", notes: null },
    });
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByText("Jane Doe")).toBeTruthy();
  });

  it("saves one client when it is pressed twice", async () => {
    await openClients();
    await press("Add client");
    type("Name", "Jane Doe");
    type("Phone", "98111 22334");
    fireEvent.press(screen.getByRole("button", { name: "Create client" }));
    await press("Create client");
    expect(sentWith("POST")).toHaveLength(1);
  });

  it("empties the email and notes in the database when they are cleared", async () => {
    tables.clients = [asha()];
    await openClients();
    await press("Asha Patel");
    await press("Edit");
    expect(screen.getByLabelText("Notes").props.value).toBe("Pays by UPI");
    type("Email", "");
    type("Notes", "  ");
    await press("Save changes");
    expect(sentWith("PATCH")[0]).toMatchObject({
      params: { id: "eq.c1" },
      body: { name: "Asha Patel", phone: "98765 43210", email: null, notes: null },
    });
    expect(screen.getByText("No email")).toBeTruthy();
  });

  it("shows the client's own policies with their real insurance type and what is still owed", async () => {
    tables.clients = [asha()];
    await openClients();
    await press("Asha Patel");

    expect(screen.getByText("Motor POL-1")).toBeTruthy();
    expect(screen.getByText("Premium ₹12,000, active")).toBeTruthy();
    expect(screen.getByText("Health (no number)")).toBeTruthy();
    expect(screen.getByText("Premium —, inactive")).toBeTruthy();
    expect(screen.queryByText(/Unknown|null/)).toBeNull();

    expect(screen.getByText("Motor POL-1: ₹10,000 remaining")).toBeTruthy();
    expect(screen.getByText("Paid: ₹14,000 of ₹24,000")).toBeTruthy();
    // A payment marked as paid is settled, even when less was received.
    expect(screen.getByText("Health (no number): ₹0 remaining")).toBeTruthy();
    expect(screen.getByText(/Total remaining:/)).toHaveTextContent("Total remaining: ₹10,000");

    const [request] = sent.slice(-1);
    expect(request).toMatchObject({ table: "clients", params: { id: "eq.c1" } });
  });

  it("lists every client when there are more than 1,000", async () => {
    tables.clients = Array.from({ length: 2300 }, (_, i) => ({ id: `c${i}`, name: `Client ${i}`, created_at: "2026-12-01" }));
    await openClients();
    const { data } = screen.UNSAFE_getByType(FlatList).props;
    expect(new Set(data.map(({ id }: { id: string }) => id)).size).toBe(2300);
  });

  it("shows why it could not load instead of saying there are no clients", async () => {
    breakDown("GET clients");
    await openClients();
    expect(screen.queryByText("No clients yet")).toBeNull();
    expect(screen.getAllByText("The database is being repaired.").length).toBeGreaterThan(0);

    repair();
    await press("Try again");
    expect(screen.getByText("No clients yet")).toBeTruthy();
  });

  const UNREACHABLE = "Could not reach the server. Check your connection and try again.";

  it("gives up a request that is never answered, and tries again when asked", async () => {
    tables.clients = [asha()];
    await openApp();
    const given = neverAnswer();
    await openTab("Clients");
    await pass(20);
    expect(screen.getByText(UNREACHABLE)).toBeTruthy();
    expect(screen.queryByLabelText("Loading")).toBeNull();
    expect(given.up).toBe(1);

    answer();
    await press("Try again");
    expect(screen.queryByText(UNREACHABLE)).toBeNull();
    expect(screen.getByText("Asha Patel")).toBeTruthy();
  });

  it("does not let an old answer replace a newer one", async () => {
    await openApp();
    answerAfter(10);
    await openTab("Clients");
    await openTab("Today");
    tables.clients = [asha()];
    answer();
    await openTab("Clients");
    expect(screen.getByText("Asha Patel")).toBeTruthy();
    tables.clients = [];
    await pass(15);
    expect(screen.getByText("Asha Patel")).toBeTruthy();
    expect(screen.queryByText(UNREACHABLE)).toBeNull();
  });

  it("stops waiting for a save that is never answered", async () => {
    await openClients();
    await press("Add client");
    type("Name", "Jane Doe");
    type("Phone", "98111 22334");
    neverAnswer();
    await press("Create client");
    await pass(20);
    expect(screen.getByText(UNREACHABLE)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create client" })).toBeEnabled();
  });

  it("shows why a client's page could not load", async () => {
    tables.clients = [asha()];
    await openClients();
    breakDown("GET clients");
    await press("Asha Patel");
    expect(screen.getByText("The database is being repaired.")).toBeTruthy();
    expect(screen.queryByLabelText("Loading")).toBeNull();

    repair();
    await press("Try again");
    expect(screen.getByText("Phone: 98765 43210")).toBeTruthy();
  });
});
