import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import { ContactPanel } from "./contact-panel";
import { fetchChatClient } from "./message.queries.server";
import type { Conversation } from "./message.types";

const refresh = vi.fn();
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [] }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

const asha = { id: uuid(1), name: "Asha", phone: "98765 43210", created_at: "2026-01-01" };
const talk = { id: uuid(9), contact_phone: asha.phone, is_linked: false, client_matches: 1 } as Conversation;

let api: ReturnType<typeof fakeDataApi>;
beforeEach(() => {
  const payment = (n: number, facts: object) => ({ id: uuid(n), policy_id: uuid(5), status: "pending", paid_on: null, amount_due: 1200, amount_paid: 0, ...facts });
  const payments = [payment(11, { due_date: "2020-01-10" }), payment(12, { due_date: "2099-01-10" }), payment(13, { due_date: "2019-01-10", status: "paid", amount_paid: 1200 })];
  const policy = {
    id: uuid(5), client_id: asha.id, policy_number: "POL-1", frequency: "yearly", status: "active", created_at: "2026-01-01",
    insurance_types: { name: "Motor" }, clients: asha, payments
  };
  api = fakeDataApi({ clients: [asha], policies: [policy], payments, conversation_permissions: [] });
  api.tables = new Proxy(api.tables, { get: (tables, name: string) => tables[name] ?? [] });
});
afterEach(() => vi.unstubAllGlobals());

it("marks an open payment as paid beside the chat, for clients who write that they have paid", async () => {
  const client = await fetchChatClient(asha.id, talk.id);
  render(<ToastProvider><ContactPanel talk={talk} client={client} options={[]} /></ToastProvider>);

  const section = within(screen.getByRole("heading", { name: "Open payments" }).closest("section")!);
  const buttons = section.getAllByRole("button", { name: "Mark paid" });
  expect(buttons).toHaveLength(2);
  expect(buttons[0]).toHaveAccessibleDescription("Motor policy POL-1");

  await userEvent.click(buttons[0]);
  await waitFor(() => expect(api.tables.payments[0]).toMatchObject({ status: "paid", amount_paid: 1200 }));
  expect(screen.getByText("Marked ₹1,200 from Asha as paid.")).toBeInTheDocument();
  expect(api.tables.payments[1]).toMatchObject({ status: "pending" });
  expect(refresh).toHaveBeenCalled();
});
