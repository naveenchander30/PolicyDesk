import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AMOUNT_HELP } from "@/lib/money";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import { ClientForm } from "./clients/client-form";
import { InsuranceTypeForm } from "./insurance-types/insurance-type-form";
import { PaymentForm } from "./payments/payment-form";
import { PolicyForm } from "./policies/policy-form";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const client = { id: uuid(1), name: "Asha", phone: "98765 43210", created_at: "2026-01-01T00:00:00Z" };
const motor = { id: uuid(20), name: "Motor", created_at: "2026-01-01T00:00:00Z" };
const policy = {
  id: uuid(10),
  client_id: client.id,
  insurance_type_id: motor.id,
  policy_number: "POL-1",
  premium_amount: 25500.5,
  due_date: "2027-03-04",
  frequency: "yearly",
  status: "active",
  created_at: "2026-01-01T00:00:00Z",
  clients: client,
  insurance_types: motor
};

let api: ReturnType<typeof fakeDataApi>;

const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

describe("forms", () => {
  beforeEach(() => {
    push.mockReset();
    api = fakeDataApi({ clients: [], insurance_types: [], policies: [{ ...policy }], payments: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("add payment", () => {
    beforeEach(() => {
      render(<PaymentForm policy={policy} />);
    });

    it("shows how the amount was understood and saves exactly that", async () => {
      type("Amount due (₹)", "1,50,000");
      expect(screen.getByText("₹1,50,000")).toBeInTheDocument();

      type("Due Date", "2027-01-15");
      await press("Add Payment");

      expect(api.tables.payments).toMatchObject([{ policy_id: policy.id, amount_due: 150000, due_date: "2027-01-15" }]);
      expect(push).toHaveBeenCalledWith(`/policies/${policy.id}`);
    });

    it.each(["", "-75", "15,00", "abc"])("refuses %j as an amount and saves nothing", async (amount) => {
      type("Amount due (₹)", amount);
      type("Due Date", "2027-01-15");
      await press("Add Payment");

      expect(screen.getByRole("alert")).toHaveTextContent(AMOUNT_HELP);
      expect(api.requests).toEqual([]);
    });

    it("needs a due date", async () => {
      type("Amount due (₹)", "15000");
      await press("Add Payment");

      expect(screen.getByRole("alert")).toHaveTextContent("Due date is required.");
      expect(api.requests).toEqual([]);
    });
  });

  describe("policy", () => {
    it("can be added without a premium", async () => {
      render(<PolicyForm client={client} insuranceTypes={[motor]} />);
      type("Insurance Type", motor.id);
      await press("Create Policy");

      expect(api.tables.policies[1]).toMatchObject({ client_id: client.id, premium_amount: null, due_date: null });
    });

    it("refuses a premium that is not an amount", async () => {
      render(<PolicyForm client={client} insuranceTypes={[motor]} policy={policy} />);
      expect(screen.getByText("₹25,500.50")).toBeInTheDocument();

      type("Premium (₹)", "25.500");
      await press("Save Changes");

      expect(screen.getByRole("alert")).toHaveTextContent(AMOUNT_HELP);
      expect(api.requests).toEqual([]);
    });

    it("saves changes to an existing policy", async () => {
      render(<PolicyForm client={client} insuranceTypes={[motor]} policy={policy} />);
      type("Premium (₹)", "30,000");
      await press("Save Changes");

      expect(api.tables.policies[0]).toMatchObject({ id: policy.id, premium_amount: 30000, due_date: "2027-03-04" });
    });

    it("leaves a missing frequency missing", async () => {
      api.tables.policies[0].frequency = null;
      render(<PolicyForm client={client} insuranceTypes={[motor]} policy={{ ...policy, frequency: null }} />);
      type("Policy Number", "POL-2");
      await press("Save Changes");

      expect(api.tables.policies).toMatchObject([{ policy_number: "POL-2", frequency: null }]);
    });

    it("leads to adding an insurance type when there are none", () => {
      render(<PolicyForm client={client} insuranceTypes={[]} />);
      expect(screen.getByRole("link", { name: "Add an insurance type" })).toHaveAttribute("href", "/insurance-types/new");
    });
  });

  it.each([
    ["client", <ClientForm key="c" client={client} />, "Save Changes"],
    ["insurance type", <InsuranceTypeForm key="t" type={motor} />, "Save Changes"],
    ["policy", <PolicyForm key="p" client={client} insuranceTypes={[motor]} policy={policy} />, "Save Changes"]
  ])("says why a %s was not saved and lets the agent try again", async (_name, form, button) => {
    api.failure = { status: 403, body: '{"code":"42501","message":"permission denied for table"}' };
    render(form);
    await press(button);

    expect(await screen.findByRole("alert")).toHaveTextContent("You do not have access to this record.");
    expect(screen.getByRole("button", { name: button })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });
});
