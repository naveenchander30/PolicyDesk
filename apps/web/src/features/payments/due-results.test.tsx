import type { DueRow } from "@policydesk/shared/due-list";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DuePage from "@/app/(app)/due/page";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import { namesInWords, rangeOf } from "./due-page";
import { DueResults } from "./due-results";

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [] }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const row = (n: number, client_name: string, due_date: string, facts: Partial<DueRow> = {}): DueRow => ({
  payment_id: uuid(n), due_date, owed: 1000.5, policy_id: uuid(50 + n), policy_number: `POL-${n}`, vehicle_number: null, insurance_type: "Motor",
  client_id: uuid(100 + n), client_name, client_phone: "98765 43210", family_id: null, family_name: null, contact_id: null, contact_name: null, contact_phone: null, ...facts
});
const rao = { family_id: uuid(9), family_name: "Rao", contact_id: uuid(77), contact_name: "Meena Rao", contact_phone: "98765 43219" };
const range = { from: "2026-12-28", until: "2027-01-03" };

let api: ReturnType<typeof fakeDataApi>;
let list: DueRow[];
const show = async (props = {}) =>
  render(await DueResults({ range, withOverdue: false, byPerson: false, page: 1, isWhole: false, hrefOf: (page) => `?page=${page}`, wholeHref: "?all=1", ...props }));
const rows = () => screen.getAllByRole("row").slice(1);

describe("due lists", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-29T06:00:00Z"), toFake: ["Date"] });
    // jsdom knows the element but not how to open or close it.
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
    list = [row(1, "Asha Rao", "2026-12-28", rao), row(2, "Bilal", "2026-12-30"), row(3, "Bela Rao", "2027-01-02", rao)];
    api = fakeDataApi({ client_permissions: [] });
    api.functions.due_list = () => list;
    api.tables.payments = list.map(({ payment_id, due_date, owed }) => ({ id: payment_id, due_date, amount_due: owed, amount_paid: 0, status: "pending" }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ["this-week", "2026-12-28", "2027-01-03"],
    ["next-week", "2027-01-04", "2027-01-10"],
    ["this-month", "2026-12-01", "2026-12-31"],
    ["next-month", "2027-01-01", "2027-01-31"]
  ] as const)("%s goes from %s to %s", (span, from, until) => {
    expect(rangeOf(span, "2026-12-29")).toEqual({ from, until });
  });

  it("names each person once", () => {
    expect(namesInWords(["Asha", "Asha"])).toBe("Asha");
    expect(namesInWords(["Asha", "Bela", "Asha", "Chitra"])).toBe("Asha, Bela and Chitra");
  });

  it("lists every payment by day with the total, and marks what is overdue", async () => {
    await show();
    expect(rows().map((item) => item.querySelector(".row-name")!.textContent)).toEqual(["Asha Rao", "Bilal", "Bela Rao"]);
    expect(rows()[0]).toHaveTextContent("28 Dec 2026 overdue");
    expect(rows()[1]).not.toHaveTextContent("overdue");
    expect(screen.getByText("₹3,001.50")).toBeInTheDocument();
    expect(screen.getByText("Printed on 29 Dec 2026")).toBeInTheDocument();
    expect(api.requests.find(({ table }) => table === "due_list")!.body).toEqual({ p_from: range.from, p_until: range.until, p_with_overdue: false });
  });

  it("does not write about a payment that was paid after the page was opened", async () => {
    await show({ byPerson: true });
    Object.assign(api.tables.payments[2], { status: "paid", amount_paid: 1000.5 });
    await userEvent.click(screen.getByRole("button", { name: "Message Bilal on WhatsApp" }));
    const text = async (name: string) =>
      ((await within(screen.getByRole("dialog", { name: `Message ${name}` })).findByRole("textbox")) as HTMLTextAreaElement).value;
    expect(await text("Bilal")).toContain("₹1,000");

    Object.assign(api.tables.payments[1], { status: "paid", amount_paid: 1000 });
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await userEvent.click(screen.getByRole("button", { name: "Message Bilal on WhatsApp" }));
    const dialog = within(screen.getByRole("dialog", { name: "Message Bilal" }));
    expect(await dialog.findByText("Nothing is left to pay here. It was paid or deleted in the meantime.")).toBeInTheDocument();
    expect(dialog.queryByRole("link", { name: "Open WhatsApp" })).not.toBeInTheDocument();
  });

  it("writes one message to the contact of a family, and says first whom it names", async () => {
    await show({ byPerson: true });
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toHaveTextContent("Meena Raofor the family Rao: Asha Rao and Bela Rao2 payments, from 28 Dec 2026₹2,001");
    // The person it goes to, who can have asked not to be messaged.
    expect(screen.getByRole("link", { name: "Meena Rao" })).toHaveAttribute("href", `/clients/${uuid(77)}`);

    await userEvent.click(screen.getByRole("button", { name: "Message Meena Rao on WhatsApp" }));
    const dialog = within(screen.getByRole("dialog", { name: "Message Meena Rao" }));
    expect(await dialog.findByText("Goes to Meena Rao and names payments of Asha Rao and Bela Rao.")).toBeInTheDocument();
    expect((dialog.getByRole("textbox") as HTMLTextAreaElement).value).toContain("- Bela Rao, Motor POL-3: ₹1,000.50, due 2 Jan 2027");
  });

  it("gives the list as text for the agent, in parts when it is long", async () => {
    list = Array.from({ length: 80 }, (_, i) => row(i + 1, `Client ${i}`, "2026-12-30"));
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Send the list to myself" }));
    const texts = await screen.findAllByRole("textbox") as HTMLTextAreaElement[];
    expect(texts.length).toBeGreaterThan(1);
    expect(texts[0]).toHaveAccessibleName(`Text, part 1 of ${texts.length}`);
    const link = screen.getAllByRole("link", { name: "Open in WhatsApp" })[0];
    expect(new URL(link.getAttribute("href")!).searchParams.get("text")).toBe(texts[0].value);
  });

  it("says when the text could not be loaded, and tries again", async () => {
    await show();
    api.failure = { status: 500, body: '{"code":"XX000","message":"out of memory"}' };
    await userEvent.click(screen.getByRole("button", { name: "Send the list to myself" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("out of memory");
    api.failure = null;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findByRole("textbox") as HTMLTextAreaElement).value).toContain("Bilal");
  });

  it.each([[false, "Client 25"], [true, "Client 25"]])("shows 25 at a time, and all of them to print (by person: %s)", async (byPerson, firstOfNext) => {
    list = Array.from({ length: 60 }, (_, i) => row(i + 1, `Client ${i}`, "2026-12-30"));
    const print = vi.fn();
    vi.stubGlobal("print", print);

    const { unmount } = await show({ byPerson, page: 2 });
    expect(rows()).toHaveLength(25);
    expect(rows()[0]).toHaveTextContent(firstOfNext);
    // The sum is that of the whole list.
    expect(screen.getByText("₹60,030")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next ›" })).toHaveAttribute("href", "?page=3");
    expect(screen.getByText('Only page 2 of 3. The button "Print" prints the whole list.')).toHaveClass("print-only");
    expect(screen.getByRole("link", { name: "Print" })).toHaveAttribute("href", "?all=1");
    expect(print).not.toHaveBeenCalled();
    unmount();

    await show({ byPerson, isWhole: true });
    expect(rows()).toHaveLength(60);
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Only page/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to the list in pages/ })).toHaveAttribute("href", "?page=1");
    expect(screen.getByRole("button", { name: "Print" })).toBeInTheDocument();
    // It draws the whole list twice, which takes seconds on a busy computer.
  }, 20_000);

  it("prints a short list from the page itself", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("says when nothing is due, and never when it could not look", async () => {
    list = [];
    await show();
    expect(screen.getByText("No payment is due from 28 Dec 2026 to 3 Jan 2027.")).toBeInTheDocument();
    api.failure = { status: 500, body: '{"code":"XX000","message":"out of memory"}' };
    await expect(show()).rejects.toMatchObject({ message: "out of memory" });
  });

  it("keeps the other choices when one of them changes", async () => {
    const page = await DuePage({ searchParams: Promise.resolve({ span: "next-month", overdue: "1", by: "person", page: "3" }) });
    render(<>{page.props.children.slice(0, 3)}</>);
    expect(screen.getByRole("link", { name: "This week" })).toHaveAttribute("href", "/due?span=this-week&overdue=1&by=person");
    expect(screen.getByRole("link", { name: "Only these days" })).toHaveAttribute("href", "/due?span=next-month&by=person");
    expect(screen.getByRole("link", { name: "By person" })).toHaveAttribute("aria-current", "true");
  });
});
