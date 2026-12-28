import { fireEvent, screen } from "@testing-library/react-native";
import { breakDown, openApp, pass, pickDay, press, repair, sentWith, tables, type, useTestApp } from "../test-app";
import { AMOUNT_HELP } from "@/lib/money";

const policy = (id: string, client: string, number: string | null) => ({
  id,
  policy_number: number,
  premium_amount: 12000,
  signed_on: "2025-12-15",
  status: "active",
  insurance_types: { name: "Motor" },
  clients: { name: client },
});

async function openForm() {
  await openApp();
  await press("Record Payment");
}

const save = () => press("Create Payment");

async function turnOnAlreadyPaid() {
  fireEvent(screen.getByLabelText("Already paid"), "valueChange", true);
  await pass(1);
}

describe("payment form", () => {
  useTestApp();

  beforeEach(() => {
    tables.policies = [policy("p1", "Asha", "POL-1"), policy("p2", "Asha", "POL-2"), policy("p3", "Ravi", null)];
  });

  it("asks for what is missing and saves nothing until then", async () => {
    await openForm();
    await save();
    expect(screen.getByText("Choose a policy.")).toBeTruthy();

    await press(/^Policy: /);
    await press("Asha - Motor POL-2");
    await save();
    expect(screen.getAllByText(AMOUNT_HELP).length).toBeGreaterThan(0);

    type("Amount due (₹)", "15,000");
    await save();
    expect(screen.getByText("Enter a valid due date.")).toBeTruthy();
    expect(sentWith("POST")).toEqual([]);
  });

  it("saves 15,000 as 15000, unpaid and without a payment date, and goes back", async () => {
    await openForm();
    await press(/^Policy: /);
    await press("Asha - Motor POL-2");
    type("Amount due (₹)", "15,000");
    expect(screen.getByText("₹15,000")).toBeTruthy();
    await pickDay("Due date", "2027-01-15");
    await save();

    expect(sentWith("POST")).toEqual([
      expect.objectContaining({
        table: "payments",
        body: { policy_id: "p2", amount_due: 15000, due_date: "2027-01-15", status: "pending" },
      }),
    ]);
    expect(screen.queryByText("Create Payment")).toBeNull();
    expect(screen.getByText("Active policies")).toBeTruthy();
  });

  it.each(["-75", "0", "15.000,00", "1500 or so"])("saves nothing for %p", async (amount) => {
    await openForm();
    await press(/^Policy: /);
    await press("Asha - Motor POL-1");
    await pickDay("Due date", "2027-01-15");
    type("Amount due (₹)", amount);
    await save();
    expect(screen.getAllByText(AMOUNT_HELP).length).toBeGreaterThan(0);
    expect(sentWith("POST")).toEqual([]);
  });

  it("saves status, amount and date together for a payment that is already paid", async () => {
    await openForm();
    await press(/^Policy: /);
    await press("Ravi - Motor (no number)");
    type("Amount due (₹)", "1,50,000.50");
    await pickDay("Due date", "2026-12-15");
    expect(screen.queryByText("Paid on")).toBeNull();
    await turnOnAlreadyPaid();
    expect(screen.getByLabelText("Paid on: 23 Dec 2026")).toBeTruthy();
    await pickDay("Paid on", "2026-12-12");
    await save();

    expect(sentWith("POST")[0].body).toEqual({
      policy_id: "p3",
      amount_due: 150000.5,
      due_date: "2026-12-15",
      status: "paid",
      amount_paid: 150000.5,
      paid_on: "2026-12-12",
    });
  });

  it("keeps what was entered when saving fails", async () => {
    await openForm();
    await press(/^Policy: /);
    await press("Asha - Motor POL-1");
    type("Amount due (₹)", "500");
    await pickDay("Due date", "2027-01-15");
    breakDown("POST payments");
    await save();
    expect(screen.getByText("The database is being repaired.")).toBeTruthy();
    expect(screen.getByLabelText("Amount due (₹)").props.value).toBe("500");
  });

  it("says so when the policies cannot be loaded", async () => {
    await openApp();
    breakDown("GET policies");
    await press("Record Payment");
    expect(screen.getByText("The database is being repaired.")).toBeTruthy();
    expect(screen.queryByText("There are no policies yet. Add the policy first.")).toBeNull();
    expect(screen.queryByText("Create Payment")).toBeNull();

    repair();
    await press("Try again");
    expect(screen.getByText("Create Payment")).toBeTruthy();
  });
});
