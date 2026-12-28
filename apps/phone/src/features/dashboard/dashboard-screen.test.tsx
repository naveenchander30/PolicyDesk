import { screen } from "@testing-library/react-native";
import { breakDown, openApp, openTab, pass, press, repair, tables, useTestApp } from "../test-app";
import { supabase } from "@/lib/supabase";

const FIGURES = ["Overdue payments", "Pending payments", "Paid this month", "Clients", "Active policies"];

const shownFigures = () =>
  screen.queryAllByRole("button", { name: /: \d+$/ }).map((card) => card.props.accessibilityLabel);

describe("dashboard", () => {
  useTestApp();

  beforeEach(() => {
    tables.clients = [{ id: "c1", name: "Asha" }, { id: "c2", name: "Ravi" }];
    tables.policies = [{ status: "active" }, { status: "active" }, { status: "active" }, { status: "inactive" }];
    tables.payments = [
      { status: "pending", due_date: "2026-12-22" }, // overdue: it is already the 23rd in India
      { status: "pending", due_date: "2026-12-23" },
      { status: "pending", due_date: "2027-03-01" },
      { status: "pending", due_date: null },
      { status: "paid", due_date: "2026-11-01", paid_on: "2026-12-01" },
      { status: "paid", due_date: "2026-11-01", paid_on: "2026-12-22" },
      { status: "paid", due_date: "2026-11-01", paid_on: "2026-11-30" },
      { status: "paid", due_date: "2026-11-01", paid_on: "2027-01-01" },
    ];
  });

  it("shows the five figures", async () => {
    await openApp();
    expect(shownFigures()).toEqual([
      "Overdue payments: 1",
      "Pending payments: 3",
      "Paid this month: 2",
      "Clients: 2",
      "Active policies: 3",
    ]);
  });

  it("shows why it could not load instead of zeros, and tries again", async () => {
    breakDown("GET payments");
    await openApp();
    expect(screen.getByText("The database is being repaired.")).toBeTruthy();
    expect(shownFigures()).toEqual([]);
    for (const figure of FIGURES.slice(0, 3)) expect(screen.queryByText(figure)).toBeNull();
    expect(screen.queryByText("0")).toBeNull();

    repair();
    await press("Try again");
    expect(screen.queryByText("The database is being repaired.")).toBeNull();
    expect(shownFigures()).toHaveLength(5);
  });

  it("is up to date after coming back, and keeps its figures while it loads", async () => {
    await openApp();
    await openTab("Clients");
    tables.clients.push({ id: "c3", name: "Meera" });

    const answer = globalThis.fetch;
    globalThis.fetch = async (...request) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      return answer(...request);
    };
    await openTab("Dashboard");
    expect(shownFigures()).toContain("Clients: 2");
    await pass(5);
    expect(shownFigures()).toContain("Clients: 3");
  });

  it("opens the matching list from a figure", async () => {
    const policies = { insurance_types: { name: "Motor" }, clients: { name: "Asha" }, policy_number: "POL-1" };
    tables.payments = [
      { id: "p1", status: "pending", amount_due: 100, due_date: "2026-12-15", policies },
      { id: "p2", status: "pending", amount_due: 200, due_date: "2027-01-15", policies },
      { id: "p3", status: "paid", amount_due: 300, amount_paid: 300, paid_on: "2026-12-12", policies },
    ];
    await openApp();

    await press("Overdue payments: 1");
    expect(screen.getByText("Due 15 Dec 2026")).toBeTruthy();
    expect(screen.queryByText("Due 15 Jan 2027")).toBeNull();

    await openTab("Dashboard");
    await press("Paid this month: 1");
    expect(screen.getByText("Paid 12 Dec 2026")).toBeTruthy();
    expect(screen.queryByText("Due 15 Dec 2026")).toBeNull();
  });

  it("says so when signing out fails", async () => {
    jest.spyOn(supabase.auth, "signOut").mockResolvedValue({
      error: { name: "AuthRetryableFetchError", message: "Network request failed" } as never,
    });
    await openApp();
    await press("Sign Out");
    expect(
      screen.getByText("You are still signed in. Could not reach the server. Check your connection and try again."),
    ).toBeTruthy();
  });
});
