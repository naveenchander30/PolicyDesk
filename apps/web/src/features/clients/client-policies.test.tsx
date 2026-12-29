import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { PolicyWithHistory } from "@/features/policies/policy.types";
import { uuid } from "@/test/fake-data-api";
import { ClientPolicies } from "./client-policies";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const paid = (n: number, day: string) => ({
  id: uuid(n), policy_id: uuid(1), status: "paid", due_date: day, paid_on: day, amount_due: 1000 + n, amount_paid: 1000 + n, created_at: day
});
const open = (n: number, due_date: string) => ({
  id: uuid(n), policy_id: uuid(1), status: "pending", due_date, paid_on: null, amount_due: 1200, amount_paid: 0, created_at: due_date
});

function policy(payments: PolicyWithHistory["payments"]): PolicyWithHistory {
  return {
    id: uuid(1),
    client_id: uuid(2),
    insurance_type_id: uuid(3),
    policy_number: "POL-1",
    frequency: "yearly",
    status: "active",
    created_at: "2026-01-01T00:00:00Z",
    insurance_types: { name: "Health" },
    clients: { id: uuid(2), name: "Asha" },
    payments
  };
}

const show = (policies: PolicyWithHistory[]) =>
  render(<ToastProvider><ClientPolicies policies={policies} clientId={uuid(2)} /></ToastProvider>);
const lists = () => screen.getAllByRole("list").map((list) =>
  within(list).queryAllByRole("listitem").map((item) => item.textContent)
);

describe("ClientPolicies", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-28T06:00:00Z"), toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows what is still to pay, oldest first, and what was paid before, latest first", () => {
    show([policy([open(3, "2027-06-01"), paid(1, "2024-12-20"), open(4, "2026-12-26"), paid(2, "2025-12-21")])]);

    expect(lists()).toEqual([
      ["2 days late₹1,200Mark paid", "Due 1 Jun 2027₹1,200Mark paid"],
      ["2025 21 Dec₹1,002", "2024 20 Dec₹1,001"]
    ]);
    expect(screen.getByRole("article", { name: "Health" })).toHaveTextContent(
      "2 years paid, one band each. The open ring is ₹1,200, 2 days late."
    );
  });

  it("says how long a late premium can still be paid, always as a guide", () => {
    const late = policy([open(3, "2026-12-20")]);
    show([{ ...late, insurance_types: { name: "Life", category: "life" } }]);
    expect(screen.getByRole("article")).toHaveTextContent("Usually 22 days left to pay, until 19 Jan 2027.");
    expect(screen.getByText(/no promise of cover/)).toHaveTextContent("You can enter other days on each policy");
  });

  it("says nothing about paying late when nothing is late", () => {
    show([policy([open(3, "2027-01-20")])]);
    expect(screen.queryByText(/no promise of cover/)).not.toBeInTheDocument();
  });

  it("leads to the policy when it has more payments than fit", () => {
    show([policy(Array.from({ length: 7 }, (_, i) => paid(i + 1, `${2019 + i}-05-01`)))]);
    expect(lists()[0]).toHaveLength(5);
    expect(screen.getByRole("link", { name: "All 7 payments" })).toHaveAttribute("href", `/policies/${uuid(1)}`);
  });

  it("does not invent a history", () => {
    show([policy([])]);
    expect(screen.getByRole("article")).toHaveTextContent("No full year recorded yet, only a dot in the middle. No payments recorded.");
    expect(screen.getByText("Nothing is recorded yet.")).toBeInTheDocument();
  });

  it("says so when there are no policies, and offers to add one", () => {
    show([]);
    expect(screen.getByText("No policies yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add policy" })).toHaveAttribute("href", `/clients/${uuid(2)}/policies/new`);
  });
});
