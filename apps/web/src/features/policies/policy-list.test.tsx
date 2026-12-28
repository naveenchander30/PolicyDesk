import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PolicyList } from "./policy-list";
import type { PolicyWithDetails } from "./policy.types";

const policy = (number: number, client = `Client ${number}`, type = "Motor"): PolicyWithDetails => ({
  id: String(number),
  client_id: `c${number}`,
  insurance_type_id: type,
  policy_number: `POL-${number}`,
  premium_amount: 12400,
  due_date: "2027-03-04",
  frequency: "yearly",
  status: "active",
  created_at: "2026-03-05T06:00:00Z",
  clients: { id: `c${number}`, name: client },
  insurance_types: { name: type }
});

const rows = () => screen.getAllByRole("row").slice(1);
const search = (value: string) => fireEvent.change(screen.getByRole("searchbox", { name: "Search policies" }), { target: { value } });

describe("PolicyList", () => {
  it.each([
    ["a client", "asha", "Asha Rao"],
    ["a number", "pol-2", "Imran Khan"],
    ["a type", "health", "Imran Khan"]
  ])("finds policies by %s", async (_what, words, client) => {
    render(<PolicyList policies={[policy(1, "Asha Rao"), policy(2, "Imran Khan", "Health")]} />);
    search(words);

    expect(await screen.findByText("Showing 1 of 2 policies")).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent(client);
  });

  it("shows 25 at a time, and a search starts at its first page", async () => {
    render(<PolicyList policies={Array.from({ length: 60 }, (_, i) => policy(i + 1))} />);
    expect(rows()).toHaveLength(25);

    fireEvent.click(screen.getByRole("button", { name: "Next ›" }));
    fireEvent.click(screen.getByRole("button", { name: "Next ›" }));
    expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    expect(rows()).toHaveLength(10);
    expect(screen.getByRole("button", { name: "Next ›" })).toBeDisabled();

    search("Client 1");
    expect(await screen.findByText("Showing 11 of 60 policies")).toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent("Client 1");
  });

  it("says that nothing matches, and that there is nothing yet", async () => {
    const { rerender } = render(<PolicyList policies={[policy(1)]} />);
    search("nobody");
    expect(await screen.findByText("No policies match your search")).toBeInTheDocument();

    rerender(<PolicyList policies={[]} />);
    expect(screen.getByRole("link", { name: "View clients" })).toHaveAttribute("href", "/clients");
  });
});
