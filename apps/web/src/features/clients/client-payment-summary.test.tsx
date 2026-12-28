import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PolicyWithPayments } from "@/features/policies/policy.types";
import { ClientPaymentSummary } from "./client-payment-summary";

function policy(number: string, type: string, payments: PolicyWithPayments["payments"]): PolicyWithPayments {
  return {
    id: number,
    client_id: "client",
    insurance_type_id: type,
    policy_number: number,
    premium_amount: 15000,
    status: "active",
    created_at: "2026-01-01T00:00:00Z",
    insurance_types: { name: type },
    clients: { id: "client", name: "Asha" },
    payments
  };
}

const rows = () => screen.getAllByRole("row").slice(1).map((row) =>
  [...row.querySelectorAll("td")].map((cell) => cell.textContent)
);

describe("ClientPaymentSummary", () => {
  it("adds up each policy's payments and the total still owed", () => {
    render(
      <ClientPaymentSummary
        policies={[
          policy("POL-001", "Motor", [{ id: "1", status: "pending", amount_due: 15000, amount_paid: 5000 }]),
          policy("POL-042", "Health", [
            { id: "2", status: "pending", amount_due: 20000, amount_paid: 5000 },
            { id: "3", status: "paid", amount_due: 10000, amount_paid: 10000 }
          ])
        ]}
      />
    );

    expect(rows()).toEqual([
      ["POL-001", "Motor", "POL-001, ₹5,000 paid", "₹15,000", "₹15,000", "₹5,000", "₹10,000"],
      ["POL-042", "Health", "POL-042, ₹15,000 paid", "₹15,000", "₹30,000", "₹15,000", "₹15,000"]
    ]);
    expect(screen.getByText("Total remaining: ₹25,000")).toBeInTheDocument();
  });

  it("owes nothing for a payment marked as paid, whatever amount was recorded", () => {
    render(
      <ClientPaymentSummary
        policies={[policy("POL-001", "Motor", [{ id: "4", status: "paid", amount_due: 15000, amount_paid: 0 }])]}
      />
    );

    expect(rows()[0].at(-1)).toBe("₹0");
    expect(screen.getByText("Total remaining: ₹0")).toBeInTheDocument();
  });

  it("shows empty state when no policies", () => {
    render(<ClientPaymentSummary policies={[]} />);
    expect(screen.getByText(/no payments/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
