import { fireEvent, screen } from "@testing-library/react-native";
import { FlatList } from "react-native";
import {
  breakDown, loseAnswers, openApp, openTab, pass, press, repair, sentWith, tables, useTestApp,
} from "../test-app";

const policies = { policy_number: "POL-1", insurance_types: { name: "Motor" }, clients: { name: "Asha" } };

const payment = (id: string, due_date: string | null, other = {}) => ({
  id,
  policy_id: "p1",
  due_date,
  amount_due: 12000,
  amount_paid: 0,
  paid_on: null,
  status: "pending",
  policies,
  ...other,
});

const paid = (id: string, paid_on: string) => payment(id, "2026-11-01", { status: "paid", amount_paid: 12000, paid_on });

const shownDates = () => screen.queryAllByText(/^(Due|Paid) \d|^No due date/).map((line) => line.props.children);

async function openList() {
  await openApp();
  await openTab("Payments");
}

describe("payment list", () => {
  useTestApp();

  it("shows the oldest debts first, and each view its own payments", async () => {
    tables.payments = [
      payment("a", null),
      payment("b", "2027-01-15"),
      paid("c", "2026-12-01"),
      payment("d", "2026-12-15"),
      payment("e", "2026-12-23"),
      paid("f", "2026-12-12"),
    ];
    await openList();
    expect(shownDates()).toEqual(["Due 15 Dec 2026", "Due 23 Dec 2026", "Due 15 Jan 2027", "No due date"]);
    expect(screen.getAllByText("Asha")).toHaveLength(4);
    expect(screen.getAllByText("Motor POL-1")).toHaveLength(4);
    expect(screen.getAllByText("₹12,000")).toHaveLength(4);

    await press("Overdue");
    expect(shownDates()).toEqual(["Due 15 Dec 2026"]);

    await press("Paid");
    expect(shownDates()).toEqual(["Paid 12 Dec 2026", "Paid 1 Dec 2026"]);
    expect(screen.queryByText("Mark paid")).toBeNull();
  });

  it("shows what was received for a paid payment, and what is due for others", async () => {
    tables.payments = [
      payment("a", "2026-12-15", { amount_paid: 2000 }),
      { ...paid("b", "2026-12-12"), amount_paid: 3000 },
      { ...paid("c", "2026-12-11"), amount_due: 700, amount_paid: 0 },
    ];
    await openList();
    expect(screen.getByText("₹12,000")).toBeTruthy();

    await press("Paid");
    expect(screen.getByText("₹3,000")).toBeTruthy();
    expect(screen.queryByText("₹12,000")).toBeNull();
    // A payment from before the rules, without an amount received.
    expect(screen.getByText("₹700")).toBeTruthy();
  });

  it("marks a payment as paid with status, amount and date, and puts all three back with Undo", async () => {
    tables.payments = [payment("a", "2026-12-15", { amount_paid: 2000 })];
    await openList();
    await press("Mark paid");

    expect(sentWith("PATCH")).toEqual([
      expect.objectContaining({
        params: expect.objectContaining({ id: "eq.a", status: "eq.pending" }),
        body: { status: "paid", amount_paid: 12000, paid_on: "2026-12-23" },
      }),
    ]);
    expect(screen.getByText("Marked ₹12,000 from Asha as paid.")).toBeTruthy();
    expect(shownDates()).toEqual([]);

    await press("Undo");
    expect(sentWith("PATCH")[1]).toMatchObject({
      params: { id: "eq.a", status: "eq.paid", amount_paid: "eq.12000", paid_on: "eq.2026-12-23" },
      body: { status: "pending", amount_paid: 2000, paid_on: null },
    });
    expect(screen.getByText("Undone. ₹12,000 from Asha is unpaid again.")).toBeTruthy();
    expect(shownDates()).toEqual(["Due 15 Dec 2026"]);
  });

  it("does not overwrite a payment that was already marked as paid elsewhere", async () => {
    tables.payments = [payment("a", "2026-12-15")];
    await openList();
    Object.assign(tables.payments[0], { status: "paid", amount_paid: 12000, paid_on: "2026-12-20" });
    await press("Mark paid");

    expect(screen.getByText("This payment was already marked as paid.")).toBeTruthy();
    expect(screen.queryByText("Undo")).toBeNull();
    expect(tables.payments[0].paid_on).toBe("2026-12-20");
    expect(shownDates()).toEqual([]);
  });

  it("does not undo a change that was made in the meantime", async () => {
    tables.payments = [payment("a", "2026-12-15")];
    await openList();
    await press("Mark paid");
    Object.assign(tables.payments[0], { amount_paid: 8500, paid_on: "2026-12-20" });
    await press("Undo");

    expect(screen.getByText("Nothing to undo, because this payment was changed in the meantime.")).toBeTruthy();
    expect(tables.payments[0]).toMatchObject({ status: "paid", amount_paid: 8500, paid_on: "2026-12-20" });
  });

  it("admits when it is not certain whether marking or undoing was saved", async () => {
    tables.payments = [payment("a", "2026-12-15"), payment("b", "2026-12-16", { amount_due: 500 })];
    await openList();
    loseAnswers("PATCH payments");
    await press(/^Mark paid/);
    expect(screen.getByText(/^Not sure whether ₹500 from Asha was marked as paid\. Could not reach the server\./)).toBeTruthy();
    expect(screen.queryByText("Undo")).toBeNull();
    // The list was read again and shows how it really is.
    expect(shownDates()).toEqual(["Due 15 Dec 2026"]);

    repair();
    await press("Mark paid");
    loseAnswers("PATCH payments");
    await press("Undo");
    expect(screen.getByText(/^Not sure whether ₹12,000 from Asha is unpaid again\./)).toBeTruthy();
    expect(shownDates()).toEqual(["Due 15 Dec 2026"]);
  });

  it("says so when marking or undoing fails, and offers Undo again", async () => {
    tables.payments = [payment("a", "2026-12-15")];
    await openList();
    breakDown("PATCH payments");
    await press("Mark paid");
    expect(screen.getByText("Could not mark ₹12,000 from Asha as paid. The database is being repaired.")).toBeTruthy();
    expect(shownDates()).toEqual(["Due 15 Dec 2026"]);

    repair();
    await press("Mark paid");
    breakDown("PATCH payments");
    await press("Undo");
    expect(screen.getByText("Could not undo. ₹12,000 from Asha is still marked as paid. The database is being repaired.")).toBeTruthy();

    repair();
    await press("Undo");
    expect(tables.payments[0].status).toBe("pending");
  });

  it("offers no Mark paid for a payment without an amount", async () => {
    tables.payments = [payment("a", "2026-12-15", { amount_due: null })];
    await openList();
    expect(shownDates()).toEqual(["Due 15 Dec 2026"]);
    expect(screen.queryByText("Mark paid")).toBeNull();
  });

  it("loads more at the end of the list", async () => {
    tables.payments = Array.from({ length: 130 }, (_, i) => payment(String(i).padStart(3, "0"), "2026-12-15"));
    await openList();
    const list = () => screen.UNSAFE_getAllByType(FlatList).at(-1)!;
    const seen = [list().props.data.length];

    for (let i = 0; i < 3; i++) {
      fireEvent(list(), "endReached");
      await pass(1);
      seen.push(list().props.data.length);
    }
    expect(seen).toEqual([50, 100, 130, 130]);
  });

  it("shows why it could not load instead of an empty list", async () => {
    breakDown("GET payments");
    await openList();
    expect(screen.queryByText("No payments are waiting to be paid")).toBeNull();
    // The dashboard, in its own tab, shows the same reason.
    expect(screen.getAllByText("The database is being repaired.").length).toBeGreaterThan(0);

    repair();
    await press("Try again");
    expect(screen.getByText("No payments are waiting to be paid")).toBeTruthy();
  });
});
