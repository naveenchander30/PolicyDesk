import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { DeleteClient } from "./delete-client";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const contents = { policies: 2, payments: 14, unpaid: 3, owed: 36000, received: 132000, reminders: 1, permissions: 1 };
const fetched = vi.fn();
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const deleteAsha = "Delete Asha Rao and everything listed";

beforeEach(async () => {
  push.mockReset();
  fetched.mockReset().mockResolvedValueOnce(Response.json(contents));
  vi.stubGlobal("fetch", fetched);
  render(<ToastProvider><DeleteClient client={{ id: "c1", name: "Asha Rao", phone: "1", created_at: "" }} /></ToastProvider>);
  await press("See what would be deleted");
  await screen.findByText("14 payments");
});

describe("DeleteClient", () => {
  it("shows exactly what goes, with a copy to take first", () => {
    expect(screen.getAllByRole("listitem").map((line) => line.textContent)).toEqual([
      "2 policies", "14 payments", "₹36,000 still to be paid, in 3 payments", "The record of ₹1,32,000 received", "The record of 1 reminder"
    ]);
    expect(screen.getByRole("link", { name: "Export first" })).toHaveAttribute("href", "/api/export?client=c1");
  });

  it("deletes nothing until the name is typed", async () => {
    await press(deleteAsha);
    expect(screen.getByRole("textbox")).toHaveAccessibleDescription('Type "Asha Rao" to delete this client.');
    expect(fetched).toHaveBeenCalledTimes(1);

    fetched.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await userEvent.type(screen.getByRole("textbox"), "asha rao ");
    await press(deleteAsha);

    expect(await screen.findByText("Asha Rao was deleted.")).toBeInTheDocument();
    expect(fetched).toHaveBeenLastCalledWith("/api/clients/c1", expect.objectContaining({ method: "DELETE", body: JSON.stringify({ seen: contents }) }));
    expect(push).toHaveBeenCalledWith("/clients");
  });

  it("asks again when something changed since", async () => {
    fetched.mockResolvedValueOnce(Response.json({ error: "Something changed.", contents: { ...contents, payments: 15 } }, { status: 409 }));
    await userEvent.type(screen.getByRole("textbox"), "Asha Rao");
    await press(deleteAsha);

    expect(await screen.findByText("15 payments")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.getByRole("textbox")).toHaveAccessibleDescription("Something changed.");
    expect(push).not.toHaveBeenCalled();
  });
});
