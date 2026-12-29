import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import type { PastImport } from "./import.server";
import { ImportPayments } from "./import-payments";
import { PastImports } from "./past-imports";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const policy = (n: number, client: string, facts: object = {}) => ({
  id: uuid(n), import_id: uuid(1), auto_instalments: false, status: "active", policy_number: `POL-${n}`, premium_amount: 12000,
  frequency: "yearly", due_date: "2027-01-05", clients: { id: uuid(100 + n), name: client }, insurance_types: { name: "Motor" }, ...facts
});

let api: ReturnType<typeof fakeDataApi>;
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-28T06:00:00Z"), toFake: ["Date"] });
  api = fakeDataApi({
    policies: [
      policy(11, "Asha"),
      policy(12, "Imran", { due_date: "2026-11-05" }),
      policy(13, "Meera", { due_date: "2026-12-05" }),
      policy(14, "Joseph", { frequency: null }),
      policy(15, "Of another import", { import_id: uuid(2) })
    ]
  });
  render(<ImportPayments importId={uuid(1)} />);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ImportPayments", () => {
  it("creates only what is clear, and names the rest with the reason", async () => {
    await press("Create the coming payments");
    expect(await screen.findByText(/Payments are created for 1 policy\. 3 others need a look\./)).toBeInTheDocument();
    expect(api.tables.policies.filter((row) => row.auto_instalments).map((row) => row.id)).toEqual([uuid(11)]);

    expect(screen.getAllByRole("listitem").map((item) => item.querySelector("p")!.textContent)).toEqual([
      "The due date has passed", "The due date has passed", "Missing: how often it is paid"
    ]);
    expect(screen.getByRole("link", { name: "Edit the policy of Joseph" })).toHaveAttribute("href", `/policies/${uuid(14)}/edit?payments=create`);
  });

  it("adds premiums as late only when the agent says that they are not paid", async () => {
    await press("Create the coming payments");
    await press("Imran has not paid. Add it as late");
    expect(await screen.findByText(/created for 2 policies\. 2 others need/)).toBeInTheDocument();
    expect(api.tables.policies.find((row) => row.id === uuid(12))!.auto_instalments).toBe(true);
    expect(api.tables.policies.find((row) => row.id === uuid(13))!.auto_instalments).toBe(false);
  });

  it("does the same for all of them at once", async () => {
    await press("Create the coming payments");
    await press("None of these 2 is paid. Add them as late");
    expect(await screen.findByText(/created for 3 policies\. 1 other needs/)).toBeInTheDocument();
  });

  it("says that it failed, and can try again", async () => {
    api.failure = { status: 500, body: '{"code":"57014","message":"canceling statement"}' };
    await press("Create the coming payments");
    expect(await screen.findByRole("alert")).toHaveTextContent("canceling statement");

    api.failure = null;
    await press("Create the coming payments");
    expect(await screen.findByText(/created for 1 policy/)).toBeInTheDocument();
  });

  it("shows how far it is, and keeps the count when a later part fails", async () => {
    // 100 policies are one part, so these 150 need two.
    api.tables.policies.push(...Array.from({ length: 150 }, (_, n) => policy(200 + n, `Client ${n}`)));
    let release = () => {};
    const send = globalThis.fetch;
    let updates = 0;
    vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
      const method = args[1]?.method ?? (args[0] as Request).method;
      if (method === "PATCH" && ++updates === 2) {
        await new Promise<void>((resolve) => { release = resolve; });
        return new Response('{"code":"57014","message":"canceling statement"}', { status: 500 });
      }
      return send(...args);
    });
    await press("Create the coming payments");
    expect(await screen.findByText("100 of 151 policies are done.")).toBeInTheDocument();
    release();
    expect(await screen.findByRole("alert")).toHaveTextContent("canceling statement");
    expect(screen.getByText("100 of 151 policies are done.")).toBeInTheDocument();

    await press("Create the coming payments");
    expect(await screen.findByText(/created for 151 policies/)).toBeInTheDocument();
  });

  it("can also be reached later, from the earlier imports, until every policy has payments", async () => {
    cleanup();
    const past = { id: uuid(1), file_name: "book.csv", added: { clients: 5, policies: 5 }, created_at: "2026-12-20T06:00:00Z", undone_at: null } as unknown as PastImport;
    render(<ToastProvider><PastImports imports={[{ ...past, withoutPayments: 4 }, { ...past, id: uuid(2), file_name: "old.csv", withoutPayments: 0 }]} /></ToastProvider>);
    expect(screen.getByText("4 policies have no payments yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /old\.csv.*payments|Payments.*old\.csv/ })).not.toBeInTheDocument();
    await press("Payments for the policies of book.csv");
    await press("Create the coming payments");
    expect(await screen.findByText(/Payments are created for 1 policy\./)).toBeInTheDocument();
  });
});
