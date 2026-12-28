import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import { getDashboardStats } from "./dashboard-queries.server";
import { DashboardWidgets } from "./dashboard-widgets";

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [] }) }));

const pending = (due_date: string | null) => ({ status: "pending", due_date, paid_on: null });
const paid = (due_date: string, paid_on: string | null) => ({ status: "paid", due_date, paid_on });

const tables = () => ({
  clients: [{ id: uuid(1) }, { id: uuid(2) }],
  policies: [{ status: "active" }, { status: "active" }, { status: "active" }, { status: "inactive" }],
  payments: [
    pending("2026-12-31"),
    pending("2027-01-01"),
    pending("2027-03-10"),
    pending(null),
    pending("2025-06-01"),
    paid("2025-05-01", "2026-12-31"),
    paid("2026-12-20", "2027-01-01"),
    paid("2027-02-20", "2027-01-31"),
    paid("2027-01-20", "2027-02-01"),
    paid("2025-01-01", null)
  ]
});

describe("dashboard", () => {
  beforeEach(() => {
    // Half past midnight on 1 January 2027 in India. In UTC it is still 31 December.
    vi.useFakeTimers({ now: new Date("2026-12-31T19:00:00Z"), toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("works out every figure from the dates, by the day in India", async () => {
    fakeDataApi(tables());

    expect(await getDashboardStats()).toEqual({
      overduePayments: 2,
      pendingPayments: 3,
      paidThisMonth: 2,
      clients: 2,
      activePolicies: 3
    });
  });

  it("fails instead of showing zeros", async () => {
    const api = fakeDataApi(tables());

    api.failure = { status: 500, body: '{"code":"XX000","message":"out of memory"}' };
    await expect(getDashboardStats()).rejects.toBeDefined();

    // What the data API answers when the tables were never created.
    api.failure = { status: 404, body: '{"code":"PGRST205","message":"Could not find the table"}' };
    await expect(getDashboardStats()).rejects.toBeDefined();
  });

  it("shows the figures in order, each leading to its list", () => {
    render(
      <DashboardWidgets
        stats={{ overduePayments: 2, pendingPayments: 3, paidThisMonth: 4, clients: 5, activePolicies: 6 }}
      />
    );

    const cards = screen.getAllByRole("link").slice(0, 5);
    expect(cards.map((card) => [card.textContent, card.getAttribute("href")])).toEqual([
      ["⚠️Overdue payments2", "/payments?view=overdue"],
      ["⏳Pending payments3", "/payments"],
      ["✅Paid this month4", "/payments?view=paid"],
      ["👥Clients5", "/clients"],
      ["📄Active policies6", "/policies"]
    ]);
    expect(screen.queryByText(/since last month/i)).not.toBeInTheDocument();
  });
});
