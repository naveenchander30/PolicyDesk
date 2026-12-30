import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import { ClientList } from "./client-list";

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [] }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/clients",
  useSearchParams: () => new URLSearchParams()
}));

const client = (n: number, name: string, created_at = "2026-01-01") => ({ id: uuid(n), name, phone: `98765 4321${n % 10}`, created_at });
const payment = (n: number, clientNumber: number, due_date: string | null, facts: object = {}) => ({
  id: uuid(n), policy_id: uuid(500 + n), status: "pending", due_date, paid_on: null, amount_due: 1000, amount_paid: 0,
  policies: { client_id: uuid(clientNumber) }, ...facts
});
const policy = (payments: ReturnType<typeof payment>[], type = "Motor") => ({
  id: payments[0].policy_id, client_id: payments[0].policies.client_id, status: "active", frequency: "yearly", insurance_types: { name: type }, payments
});

let api: ReturnType<typeof fakeDataApi>;
const show = async (props: Partial<Parameters<typeof ClientList>[0]> = {}) =>
  render(await ClientList({ query: "", sort: "due", page: 1, ...props }));
const rows = () => screen.getAllByRole("row").slice(1);
const names = () => rows().map((row) => row.querySelector(".row-name > a")!.textContent);

describe("ClientList", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-28T06:00:00Z"), toFake: ["Date"] });
    const payments = [payment(11, 1, "2027-01-20"), payment(12, 2, "2026-12-20"), payment(13, 2, "2026-12-25"), payment(14, 3, "2026-11-01")];
    api = fakeDataApi({
      clients: [client(1, "Asha", "2026-03-01"), client(2, "Bilal", "2026-05-01"), client(3, "Chitra", "2026-04-01"), client(4, "Aarav", "2026-02-01")],
      payments,
      policies: [policy([payments[0]]), policy([payments[1]]), policy([payments[2]], "Health"), policy([payments[3]])]
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("starts with who is late the longest, then who has to pay next", async () => {
    await show();
    expect(names()).toEqual(["Chitra", "Bilal", "Asha", "Aarav"]);
    expect(rows()[1]).toHaveTextContent("Motor, Health");
    // Both late payments together, and how long the older one is late.
    expect(rows()[1]).toHaveTextContent("Motor, Health, 8 days late₹2,000");
    expect(rows()[2]).toHaveTextContent("due 20 Jan 2027₹1,000");
    expect(rows()[3]).toHaveTextContent("None yetnothing to pay—");
  });

  it.each([["name", ["Aarav", "Asha", "Bilal", "Chitra"]], ["newest", ["Bilal", "Chitra", "Asha", "Aarav"]]] as const)(
    "can be sorted by %s", async (sort, expected) => {
      await show({ sort });
      expect(names()).toEqual(expected);
      const order = within(screen.getByRole("navigation", { name: "Order of the list" }));
      expect(order.getAllByRole("link").filter((link) => link.hasAttribute("aria-current"))).toHaveLength(1);
    }
  );

  it("links each client, and offers to add, import and export", async () => {
    await show();
    expect(screen.getByRole("link", { name: "Asha" })).toHaveAttribute("href", `/clients/${uuid(1)}`);
    expect(screen.getByRole("link", { name: "Add client" })).toHaveAttribute("href", "/clients/new");
    expect(screen.getByRole("link", { name: "Import" })).toHaveAttribute("href", "/import");
    expect(screen.getByRole("link", { name: "Export" })).toHaveAttribute("href", "/api/export?table=clients");
  });

  it("draws the policies, the most urgent first and not more than four", async () => {
    api.tables.policies = Array.from({ length: 6 }, (_, i) => policy([payment(30 + i, 1, `2026-12-0${6 - i}`)], `Type ${i}`));
    api.tables.payments = [];
    await show({ sort: "name" });
    expect(rows()[1].querySelectorAll(".rosette")).toHaveLength(4);
    expect(rows()[1]).toHaveTextContent("Type 5, Type 4, Type 3, Type 2, Type 1, Type 0");
  });

  it("shows 25 on a page, and the last page when asked for one past the end", async () => {
    api.tables.clients = Array.from({ length: 60 }, (_, i) => client(i + 1, `Client ${100 + i}`));
    await show({ sort: "name", page: 9 });
    expect(rows()).toHaveLength(10);
    expect(screen.getByRole("status")).toHaveTextContent("Showing 51-60 of 60 clients.");
    expect(screen.getByRole("link", { name: "‹ Prev" })).toHaveAttribute("href", "/clients?sort=name&page=2");
  });

  it("reads all clients when there are more than 1,000", async () => {
    api.tables.clients = Array.from({ length: 2345 }, (_, i) => client(i + 1, `Client ${i}`));
    await show();
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1-25 of 2,345 clients.");
  });

  it("lets the database search, keeps its order and names the policy that fits", async () => {
    const found = { id: uuid(701), policy_number: "POL-7", vehicle_number: "TN 09 AB 1234", insurance_type: "Motor" };
    api.functions.search_clients = () => [
      { ...client(1, "Asha"), email: null, policies: [found], total: 2 },
      { ...client(3, "Chitra"), email: null, policies: [], total: 2 }
    ];
    await show({ query: "tn09ab" });

    expect(api.requests).toContainEqual({ method: "POST", table: "search_clients", body: { p_query: "tn09ab", p_limit: 100 } });
    expect(names()).toEqual(["Asha", "Chitra"]);
    expect(screen.getByRole("link", { name: "Motor policy POL-7, TN 09 AB 1234" })).toHaveAttribute("href", `/policies/${uuid(701)}`);
    expect(screen.queryByRole("navigation", { name: "Order of the list" })).not.toBeInTheDocument();
  });

  it("says when a search finds nothing", async () => {
    api.functions.search_clients = () => [];
    await show({ query: "zzz" });
    expect(screen.getByText('No client, policy or vehicle fits "zzz".')).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
  });

  it("does not let a search that failed look like one that found nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    api.failure = { status: 500, body: '{"code":"XX000","message":"out of memory"}' };
    await show({ query: "asha" });
    expect(screen.getByRole("alert")).toHaveTextContent("The search did not work.");
    expect(screen.queryByText(/No client/)).not.toBeInTheDocument();
    await expect(show()).rejects.toMatchObject({ message: "out of memory" });
  });

  it("leads a new agent to the import", async () => {
    api.tables.clients = [];
    await show();
    expect(screen.getByRole("link", { name: "Import your Excel file" })).toHaveAttribute("href", "/import");
    expect(screen.getByRole("link", { name: "Add client" })).toHaveAttribute("href", "/clients/new");
  });
});
