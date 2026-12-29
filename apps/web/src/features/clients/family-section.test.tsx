import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import { FamilySection } from "./family-section";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const asha = { id: uuid(1), name: "Asha Rao", phone: "98765 43210" };
const meena = { id: uuid(2), name: "Meena Rao", phone: "98765 43211" };
const rao = { id: uuid(9), name: "Rao", contact_client_id: meena.id, members: [asha, meena] };

let api: ReturnType<typeof fakeDataApi>;
const show = (families = [rao], client = asha) => render(<ToastProvider><FamilySection client={client} families={families} /></ToastProvider>);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

describe("FamilySection", () => {
  beforeEach(() => {
    api = fakeDataApi({
      clients: [{ ...asha, family_id: null }, { ...meena, family_id: rao.id }],
      families: [{ id: rao.id, name: "Rao", contact_client_id: meena.id }]
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the members, the contact and what being the contact means", () => {
    show();
    expect(screen.getByRole("heading", { name: "Family Rao" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Meena Rao" })).toHaveAttribute("href", `/clients/${meena.id}`);
    expect(screen.getByText("Contact for the family")).toBeInTheDocument();
    expect(screen.getByText(/Make sure that everybody agrees to that/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Make/ })).toHaveLength(1);
  });

  it("changes the contact, and lets a client leave", async () => {
    show();
    await press("Make Asha Rao the contact");
    await waitFor(() => expect(api.tables.families[0].contact_client_id).toBe(asha.id));
    api.tables.clients[0].family_id = rao.id;
    await press("Leave the family");
    await waitFor(() => expect(api.tables.clients[0].family_id).toBeNull());
  });

  it("adds a client to a family that is there", async () => {
    show([{ ...rao, members: [meena] }]);
    await press("Add to a family");
    await userEvent.selectOptions(screen.getByLabelText("Which family?"), "Rao (Meena Rao)");
    expect(screen.queryByLabelText("Name of the family")).not.toBeInTheDocument();
    await press("Add to this family");
    await waitFor(() => expect(api.tables.clients[0].family_id).toBe(rao.id));
    expect(await screen.findByText("Asha Rao is in a family now.")).toBeInTheDocument();
  });

  it("needs a name for a new family, and starts with the last word of the client's", async () => {
    show([]);
    await press("Add to a family");
    const name = screen.getByLabelText("Name of the family");
    expect(name).toHaveValue("Rao");
    await userEvent.clear(name);
    await press("Start a family");
    expect(screen.getByText("Enter a name for the family.")).toHaveAttribute("role", "alert");
    expect(api.requests).toEqual([]);
  });

  it("says why it did not work and stays open", async () => {
    api.failure = { status: 403, body: '{"code":"42501","message":"permission denied"}' };
    show([]);
    await press("Add to a family");
    await press("Start a family");
    expect(await screen.findByText("You do not have access to this record.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name of the family")).toHaveValue("Rao");
  });

  it("does not move a client whom another device has moved, and leaves no empty family behind", async () => {
    api.tables.clients[0].family_id = uuid(8);
    show([]);
    await press("Add to a family");
    await press("Start a family");
    expect(await screen.findByText(/The family of this client was changed in the meantime/)).toBeInTheDocument();
    expect(api.tables.clients[0].family_id).toBe(uuid(8));
    expect(api.tables.families.map(({ id }) => id)).toEqual([rao.id]);
  });

  it("does not replace a contact that was chosen in the meantime", async () => {
    api.tables.families[0].contact_client_id = uuid(3);
    show();
    await press("Make Asha Rao the contact");
    expect(await screen.findByText(/The contact of this family was changed in the meantime/)).toBeInTheDocument();
    expect(api.tables.families[0].contact_client_id).toBe(uuid(3));
  });
});
