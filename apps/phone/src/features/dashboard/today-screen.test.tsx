import { AppState, SectionList } from "react-native";
import { act, screen } from "@testing-library/react-native";
import { answerAfter, breakDown, openApp, openTab, pass, press, repair, sentWith, tables, useTestApp } from "../test-app";
import AsyncStorage from "@react-native-async-storage/async-storage";

const FIGURES = ["Overdue payments", "Pending payments", "Paid this month", "Clients", "Active policies"];

const shownFigures = () =>
  screen.queryAllByRole("button", { name: /: \d+$/ }).map((card) => card.props.accessibilityLabel);

describe("today", () => {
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

    answerAfter(5);
    await openTab("Today");
    expect(shownFigures()).toContain("Clients: 2");
    await pass(5);
    expect(shownFigures()).toContain("Clients: 3");
  });

  it("is up to date when the app is opened again the next day, without going blank", async () => {
    const listeners = jest.spyOn(AppState, "addEventListener");
    await openApp();
    await openTab("Clients");
    await openTab("Today");
    const requests = sentWith("GET").length;
    const switchTo = (state: "active" | "background") =>
      act(() => {
        listeners.mock.calls.forEach(([, listener], i) => {
          const { remove } = listeners.mock.results[i].value;
          if (remove.mock.calls.length === 0) listener(state);
        });
      });

    switchTo("background");
    jest.setSystemTime(new Date("2026-12-23T20:00:00Z"));
    answerAfter(5);
    switchTo("active");
    expect(shownFigures()).toContain("Overdue payments: 1");
    // The instalments of the new day are created first, then everything is read.
    await pass(10);
    expect(shownFigures()).toContain("Overdue payments: 2");
    // Only the open screen reads again: its five figures, what is owed and the three parts of the list.
    expect(sentWith("GET")).toHaveLength(requests + 9);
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

    await openTab("Today");
    await press("Paid this month: 1");
    expect(screen.getByText("Paid 12 Dec 2026")).toBeTruthy();
    expect(screen.queryByText("Due 15 Dec 2026")).toBeNull();
  });

  describe("with payments to collect", () => {
    const due = (id: string, due_date: string, amount_due: number, client: { id: string; name: string }, other = {}) => ({
      id,
      policy_id: `policy-${id}`,
      status: "pending",
      due_date,
      amount_due,
      amount_paid: 0,
      paid_on: null,
      policies: {
        client_id: client.id,
        frequency: "yearly",
        insurance_types: { name: "Motor" },
        clients: client,
        payments: [
          { id: `old-${id}`, status: "paid", due_date: "2024-12-15", paid_on: "2024-12-15" },
          { id: `older-${id}`, status: "paid", due_date: "2025-12-15", paid_on: "2025-12-15" },
          { id, status: "pending", due_date, paid_on: null },
        ],
      },
      ...other,
    });

    const asha = { id: "c1", name: "Asha" };
    const ravi = { id: "c2", name: "Ravi" };

    beforeEach(() => {
      tables.payments = [
        due("a", "2026-12-15", 12000, asha),
        due("b", "2026-12-20", 500, asha, { amount_paid: 200 }),
        due("c", "2026-12-23", 7000, ravi),
        due("d", "2026-12-30", 1000, ravi),
        due("e", "2027-01-05", 900, ravi),
        due("f", "2027-02-20", 4000, ravi),
      ];
      tables.clients = [{ ...asha, phone: "98765 43210", policies: [] }, ravi];
    });

    const headers = () => screen.getAllByRole("header");

    it("says how much is late and what follows, and lists late, this week and later", async () => {
      await openApp();
      expect(headers()[0]).toHaveTextContent("₹12,300 late");
      expect(screen.getByText(/^from 1 client\.\s₹8,000 more by 30 Dec\.$/)).toBeTruthy();
      expect(headers().slice(1).map((header) => header.props.children)).toEqual(["Late", "This week", "Later"]);

      expect(screen.getByText("Motor, 8 days late")).toBeTruthy();
      expect(screen.getByText("₹300")).toBeTruthy();
      expect(screen.getByText("Motor, today")).toBeTruthy();
      expect(screen.getByText("Motor, 5 Jan")).toBeTruthy();
      // More than 30 days ahead.
      expect(screen.queryByText("₹4,000")).toBeNull();
      expect(screen.getByLabelText(/₹12,300.*late/)).toBeTruthy();
    });

    it("says that nothing is late, and that nothing is due", async () => {
      tables.payments = tables.payments.slice(2);
      await openApp();
      expect(headers()[0]).toHaveTextContent("Nothing late");
      expect(screen.getByText("₹8,000 due by 30 Dec.")).toBeTruthy();

      tables.payments = [];
      await openTab("Clients");
      await openTab("Today");
      expect(screen.getByText("Nothing is due by 30 Dec.")).toBeTruthy();
      expect(screen.getByText("Nothing to collect")).toBeTruthy();
    });

    it("shows how to begin when there are no clients yet", async () => {
      tables.clients = [];
      tables.payments = [];
      await openApp();
      expect(headers()[0]).toHaveTextContent("No clients yet");
      await press("Add client");
      expect(screen.getByLabelText(/^Phone/)).toBeTruthy();
    });

    it("shows the first 25 of a long list, and counts all of them", async () => {
      tables.payments = Array.from({ length: 1200 }, (_, i) => due(`p${i}`, "2026-12-01", 100, asha));
      await openApp();
      expect(headers()[0]).toHaveTextContent("₹1,20,000 late");
      const [late] = screen.UNSAFE_getByType(SectionList).props.sections;
      expect(late.data).toHaveLength(25);
      expect(late.count).toBe(1200);
    });

    it("opens the client of a payment", async () => {
      await openApp();
      await press("Motor, 8 days late");
      expect(screen.getByText("Phone: 98765 43210")).toBeTruthy();
    });

    it("celebrates a payment for a moment, and offers Undo then and afterwards", async () => {
      await openApp();
      await press("Mark paid: ₹12,000 from Asha");
      expect(tables.payments[0].status).toBe("paid");
      expect(screen.getByText("Paid.")).toBeTruthy();
      expect(screen.getByText("₹12,000 from Asha")).toBeTruthy();
      // The two years before, and the one that was paid now.
      expect(screen.getByText("3 years paid, one band each.")).toBeTruthy();

      // It leaves by itself, and the list is already up to date.
      await pass(3);
      expect(screen.queryByText("Paid.")).toBeNull();
      expect(headers()[0]).toHaveTextContent("₹300 late");
      expect(screen.getByText("Marked ₹12,000 from Asha as paid.")).toBeTruthy();

      await press("Undo");
      expect(tables.payments[0].status).toBe("pending");
      expect(headers()[0]).toHaveTextContent("₹12,300 late");
    });

    it("takes a payment back from the moment itself", async () => {
      await openApp();
      await press("Mark paid: ₹12,000 from Asha");
      await press("Undo");
      expect(screen.queryByText("Paid.")).toBeNull();
      expect(tables.payments[0].status).toBe("pending");
      expect(screen.getByText("Undone. ₹12,000 from Asha is unpaid again.")).toBeTruthy();
    });
  });

  it("says so when the session cannot be removed from the phone", async () => {
    await openApp();
    jest.spyOn(AsyncStorage, "removeItem").mockRejectedValueOnce(new Error("The phone's storage is full."));
    await press("Sign out");
    expect(screen.getByText("You are still signed in. The phone's storage is full.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
  });
});
