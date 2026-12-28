import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import { MissedPayments } from "./missed-payments";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => vi.unstubAllGlobals());

it("adds the payments of a pause later on, and says when it did not work", async () => {
  const api = fakeDataApi({});
  api.functions.add_missed_instalments = () => { throw new TypeError("Failed to fetch"); };
  render(<ToastProvider><MissedPayments policyId={uuid(1)} missed={[{ due_date: "2027-01-05", amount_due: 1000 }]} /></ToastProvider>);
  expect(screen.getByText(/1 payment from the pause is not added: ₹1,000 due 5 Jan 2027\./)).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Add it" }));
  expect(await screen.findByText(/^Nothing was added\./)).toBeInTheDocument();

  api.functions.add_missed_instalments = () => 1;
  await userEvent.click(screen.getByRole("button", { name: "Add it" }));
  expect(await screen.findByText("Added 1 payment.")).toBeInTheDocument();
  expect(refresh).toHaveBeenCalled();
});

it("shows nothing when nothing was missed", () => {
  const { container } = render(<ToastProvider><MissedPayments policyId={uuid(1)} missed={[]} /></ToastProvider>);
  expect(container).not.toHaveTextContent("pause");
});
