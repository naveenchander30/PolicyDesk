import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import { PaymentCorrectionForm } from "./payment-correction-form";
import { eventInWords, PaymentHistory } from "./payment-history";
import { PaymentList } from "./payment-list";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

const paid = {
  id: uuid(1),
  policy_id: uuid(10),
  amount_due: 12000,
  amount_paid: 12000,
  paid_on: "2026-12-05",
  due_date: "2026-12-01",
  status: "paid",
  created_at: "2026-11-01T00:00:00Z"
};
const open = { ...paid, id: uuid(2), status: "pending", amount_paid: 0, paid_on: null, due_date: "2027-01-01" };
const policy = {
  id: uuid(10),
  client_id: uuid(20),
  insurance_type_id: uuid(30),
  policy_number: "POL-1",
  status: "active",
  created_at: "2026-01-01T00:00:00Z",
  clients: { id: uuid(20), name: "Asha", phone: "98765 43210" },
  insurance_types: { name: "Motor" }
};

let api: ReturnType<typeof fakeDataApi>;
const show = (page: React.ReactNode) => render(<ToastProvider>{page}</ToastProvider>);
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  vi.useFakeTimers({ now: new Date("2026-12-28T06:00:00Z"), toFake: ["Date"] });
  api = fakeDataApi({ payments: [{ ...paid }, { ...open }], payment_history: [] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("editing a payment", () => {
  it("corrects a payment that is marked as paid, and takes the correction back", async () => {
    show(<PaymentCorrectionForm policy={policy} payment={paid} />);
    expect(screen.queryByText(/less than what is due/)).not.toBeInTheDocument();
    type("Amount received (₹)", "11,500");
    expect(screen.getByText("₹500 less than what is due. Marked as paid, it is not asked for any more.")).toBeInTheDocument();
    type("Paid on", "2026-12-06");
    await press("Save changes");

    expect(await screen.findByText("Payment corrected.")).toBeInTheDocument();
    expect(api.tables.payments[0]).toMatchObject({ amount_paid: 11500, paid_on: "2026-12-06", status: "paid" });
    expect(push).toHaveBeenCalledWith(`/policies/${policy.id}`);

    const takeBack = vi.fn(() => true);
    api.functions.undo_payment_change = takeBack;
    await press("Undo");
    expect(await screen.findByText("Undone. The payment is as before.")).toBeInTheDocument();
    // The payment as it was after the correction, so that a later change by somebody else is not lost.
    expect(takeBack).toHaveBeenCalledWith({
      p_payment_id: paid.id,
      p_seen: { amount_due: 12000, due_date: "2026-12-01", status: "paid", amount_paid: 11500, paid_on: "2026-12-06" }
    });
  });

  it("says what is taken back before a paid payment becomes unpaid", async () => {
    show(<PaymentCorrectionForm policy={policy} payment={paid} />);
    await userEvent.click(screen.getByRole("radio", { name: "Not paid" }));

    expect(screen.getByText("₹12,000 received on 5 Dec 2026 will be removed.")).toBeInTheDocument();
    await press("Save changes");
    await screen.findByText("Payment corrected.");
    expect(api.tables.payments[0]).toMatchObject({ status: "pending", amount_paid: 0, paid_on: null });
  });

  it("says at each field what is wrong, and saves nothing", async () => {
    show(<PaymentCorrectionForm policy={policy} payment={paid} />);
    type("Amount due (₹)", "");
    type("Paid on", "2027-02-01");
    await press("Save changes");

    expect(screen.getByLabelText("Amount due (₹)")).toHaveAccessibleDescription(/Enter the amount that is due/);
    expect(screen.getByLabelText("Paid on")).toHaveAccessibleDescription("The day it was paid cannot be after today.");
    expect(api.requests).toEqual([]);
  });

  it("does not overwrite a change from another device", async () => {
    api.tables.payments[0].amount_paid = 9000;
    show(<PaymentCorrectionForm policy={policy} payment={paid} />);
    type("Amount received (₹)", "11500");
    await press("Save changes");

    expect(await screen.findByText(/Nothing was saved, and what you typed is still here. It says now: Amount received: ₹9,000\./)).toBeInTheDocument();
    expect(api.tables.payments[0].amount_paid).toBe(9000);
    expect(screen.getByLabelText("Amount received (₹)")).toHaveValue("11500");
    expect(push).not.toHaveBeenCalled();

    await press("Load the changes");
    expect(screen.getByLabelText("Amount received (₹)")).toHaveValue("9000");
    type("Paid on", "2026-12-07");
    await press("Save changes");
    expect(await screen.findByText("Payment corrected.")).toBeInTheDocument();
    expect(api.tables.payments[0]).toMatchObject({ amount_paid: 9000, paid_on: "2026-12-07" });
  });

  it("keeps the part that was received when only the due date is corrected", async () => {
    Object.assign(api.tables.payments[1], { amount_paid: 4000 });
    show(<PaymentCorrectionForm policy={policy} payment={{ ...open, amount_paid: 4000 }} />);
    type("Due date", "2027-01-08");
    await press("Save changes");
    expect(await screen.findByText("Payment corrected.")).toBeInTheDocument();
    expect(api.tables.payments[1]).toMatchObject({ due_date: "2027-01-08", amount_paid: 4000, status: "pending" });
  });

  it("saves once when it is pressed again after a lost answer", async () => {
    show(<PaymentCorrectionForm policy={policy} payment={paid} />);
    type("Amount received (₹)", "11500");
    api.losesAnswers = true;
    await press("Save changes");
    expect(await screen.findByText(/Could not reach the server/)).toBeInTheDocument();
    api.losesAnswers = false;
    await press("Save changes");
    expect(await screen.findByText("Payment corrected.")).toBeInTheDocument();
    expect(api.requests.filter(({ method }) => method === "PATCH")).toHaveLength(1);
  });

  it("does not offer to undo when nothing was changed", async () => {
    show(<PaymentCorrectionForm policy={policy} payment={paid} />);
    await press("Save changes");
    expect(push).toHaveBeenCalled();
    expect(screen.queryByText("Payment corrected.")).not.toBeInTheDocument();
  });
});

describe("deleting a payment", () => {
  it("deletes at once and brings it back with Undo", async () => {
    api.functions.restore_payment = ({ p_payment_id }) => {
      api.tables.payments.push({ ...open, id: p_payment_id });
      return true;
    };
    show(<PaymentList payments={[open]} policy={policy} />);
    await press("Delete ₹12,000 due 1 Jan 2027");

    expect(await screen.findByText("Deleted ₹12,000 due 1 Jan 2027.")).toBeInTheDocument();
    expect(api.tables.payments).toHaveLength(1);

    await press("Undo");
    expect(await screen.findByText("₹12,000 due 1 Jan 2027 is back.")).toBeInTheDocument();
    expect(api.tables.payments).toHaveLength(2);
  });

  it("offers another try when it fails", async () => {
    api.failure = { status: 500, body: '{"code":"57014","message":"canceling statement"}' };
    show(<PaymentList payments={[open]} policy={policy} />);
    await press(/^Delete/);
    expect(await screen.findByText(/was not deleted/)).toBeInTheDocument();

    api.failure = null;
    await press("Try again");
    expect(await screen.findByText("Deleted ₹12,000 due 1 Jan 2027.")).toBeInTheDocument();
  });

  it("does not delete a payment that was paid in the meantime, and says what it is now", async () => {
    Object.assign(api.tables.payments[1], { status: "paid", amount_paid: 12000, paid_on: "2026-12-27" });
    show(<PaymentList payments={[open]} policy={policy} />);
    await press(/^Delete/);
    expect(await screen.findByText(/changed in the meantime.*Payment status: Paid/)).toBeInTheDocument();
    expect(api.tables.payments).toHaveLength(2);
  });

  it("does not claim that nothing was deleted when the answer was lost", async () => {
    api.losesAnswers = true;
    show(<PaymentList payments={[open]} policy={policy} />);
    await press(/^Delete/);
    expect(await screen.findByText(/^Not sure whether ₹12,000 due 1 Jan 2027 was deleted\./)).toBeInTheDocument();
    api.losesAnswers = false;
    await press("Try again");
    expect(await screen.findByText("Deleted ₹12,000 due 1 Jan 2027.")).toBeInTheDocument();
    expect(api.tables.payments).toHaveLength(1);
  });

  it("links to the form of each payment, also of a paid one", () => {
    show(<PaymentList payments={[paid, open]} policy={policy} />);
    expect(screen.getByRole("link", { name: "Edit ₹12,000 due 1 Dec 2026" })).toHaveAttribute(
      "href", `/policies/${policy.id}/payments/${paid.id}/edit`
    );
    expect(screen.getAllByRole("button", { name: /^Delete/ })).toHaveLength(2);
  });
});

describe("the history of payments", () => {
  const event = (id: number, facts: object) => ({
    id: uuid(id), policy_id: policy.id, payment_id: uuid(1), action: "changed", before: paid, after: paid, happened_at: `2026-12-2${id}T20:00:00Z`, ...facts
  }) as never;

  it("says what changed", () => {
    expect(eventInWords(event(1, { after: { ...paid, amount_due: 12500, due_date: "2026-12-02" } }))).toBe(
      "Due 1 Dec 2026: amount due ₹12,000 → ₹12,500, due date 1 Dec 2026 → 2 Dec 2026"
    );
    expect(eventInWords(event(1, { before: open, after: { ...paid, due_date: open.due_date } }))).toBe(
      "Due 1 Jan 2027: status not paid → paid, received — → ₹12,000, paid on — → 5 Dec 2026"
    );
  });

  it("is only read when it is opened, and brings back what is not there again", async () => {
    api.tables.payment_history = [
      event(1, { action: "deleted", payment_id: uuid(7), before: { ...open, id: uuid(7), amount_due: 700 }, after: null }),
      event(3, { action: "deleted", payment_id: uuid(7), before: { ...open, id: uuid(7), amount_due: 750 }, after: null }),
      event(2, { action: "deleted", payment_id: paid.id, before: paid, after: null, is_automatic: true })
    ];
    const restored = vi.fn(() => true);
    api.functions.restore_payment = restored;
    show(<PaymentHistory policyId={policy.id} payments={[paid]} />);
    expect(api.requests).toEqual([]);

    await userEvent.click(screen.getByText("Changes to payments"));
    const items = await screen.findAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "24 Dec 2026Deleted: ₹750 due 1 Jan 2027Bring back",
      "23 Dec 2026Deleted: ₹12,000 due 1 Dec 2026, by PolicyDesk",
      "22 Dec 2026Deleted: ₹700 due 1 Jan 2027"
    ]);
    await userEvent.click(within(items[0]).getByRole("button", { name: "Bring back" }));
    expect(restored).toHaveBeenCalledWith({ p_payment_id: uuid(7) });
  });

  it("says that nothing was changed, and never confuses that with a failure", async () => {
    api.failure = { status: 500, body: '{"code":"57014","message":"canceling statement"}' };
    show(<PaymentHistory policyId={policy.id} payments={[]} />);
    await userEvent.click(screen.getByText("Changes to payments"));
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
    expect(screen.queryByText("No payment was changed or deleted.")).not.toBeInTheDocument();

    api.failure = null;
    await press("Try again");
    expect(await screen.findByText("No payment was changed or deleted.")).toBeInTheDocument();
  });
});
