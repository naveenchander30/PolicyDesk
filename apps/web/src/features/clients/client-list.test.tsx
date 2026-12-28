import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ClientList } from "./client-list";

const mockClients = [
  { id: "1", name: "Alice", email: "alice@test.com", phone: "555-0101", notes: null, created_at: "2024-01-01" },
  { id: "2", name: "Bob", email: "bob@test.com", phone: "555-0102", notes: null, created_at: "2024-02-01" },
  { id: "3", name: "Charlie", email: null, phone: "555-0103", notes: null, created_at: "2024-03-01" },
];

describe("ClientList", () => {
  it("renders all clients", () => {
    render(<ClientList clients={mockClients} />);
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText("Charlie")).toBeInTheDocument();
  });

  it("filters by search query", async () => {
    render(<ClientList clients={mockClients} />);
    const search = screen.getByPlaceholderText("Search clients...");
    fireEvent.change(search, { target: { value: "alice" } });
    await waitFor(() => {
      expect(screen.queryByText("Bob")).not.toBeInTheDocument();
    }, { timeout: 2000 });
    expect(screen.getByText("Alice")).toBeInTheDocument();
  }, 10000);

  it("shows result count", () => {
    render(<ClientList clients={mockClients} />);
    expect(screen.getByText("Showing 3 of 3 clients")).toBeInTheDocument();
  });

  it("sorts by name on header click", () => {
    render(<ClientList clients={mockClients} />);
    const nameHeader = screen.getByText("Name");
    fireEvent.click(nameHeader);
    fireEvent.click(nameHeader);
    const rows = screen.getAllByRole("row");
    expect(rows[1].textContent).toContain("Alice");
  });

  it.each(["98765 43210", "+91 98765-43210", "09876543210", "543210"])(
    "finds a phone number searched as %j, however it is stored",
    async (search) => {
      const phones = ["+91 9876543210", "98765 43210", "098765-43210", "90000 11111"];
      render(<ClientList clients={phones.map((phone, i) => ({ ...mockClients[0], id: phone, name: `Client ${i}`, phone }))} />);
      fireEvent.change(screen.getByRole("searchbox", { name: "Search clients" }), { target: { value: search } });

      expect(await screen.findByText("Showing 3 of 4 clients")).toBeInTheDocument();
      expect(screen.queryByText("90000 11111")).not.toBeInTheDocument();
    }
  );

  it("can be sorted from the keyboard", async () => {
    render(<ClientList clients={mockClients} />);
    const created = screen.getByRole("button", { name: "Created" });
    created.focus();
    await userEvent.keyboard("{Enter}{Enter}");

    expect(screen.getByRole("columnheader", { name: "Created" })).toHaveAttribute("aria-sort", "descending");
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("Charlie");
  });

  it("pages with Prev and Next instead of one button per page", async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ ...mockClients[0], id: `${i}`, name: `Client ${10 + i}` }));
    render(<ClientList clients={many} />);

    expect(screen.getByRole("button", { name: "‹ Prev" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Next ›" }));
    await userEvent.click(screen.getByRole("button", { name: "Next ›" }));

    expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next ›" })).toBeDisabled();
    expect(screen.getAllByRole("row")).toHaveLength(6);
  });

  it.each([["some clients", mockClients], ["no clients", []]])("offers Add Client with %s", (_name, clients) => {
    render(<ClientList clients={clients} />);
    expect(screen.getByRole("link", { name: "Add Client" })).toHaveAttribute("href", "/clients/new");
  });

  it("links each client's name, View and Edit", () => {
    render(<ClientList clients={[mockClients[0]]} />);
    expect(screen.getByRole("link", { name: "Alice" })).toHaveAttribute("href", "/clients/1");
    expect(screen.getByRole("link", { name: "View" })).toHaveAttribute("href", "/clients/1");
    expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/clients/1/edit");
  });
});
