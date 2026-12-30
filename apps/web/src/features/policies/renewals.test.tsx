import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import { RenewalLine } from "./renewal-line";
import { RenewalList } from "./renewal-list";
import type { OpenRenewal } from "./renewals";

const refresh = vi.fn();
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [] }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const TODAY = "2026-12-28";
const renewal = (n: number, client_name: string, expires_on: string): OpenRenewal => ({
  policy_id: uuid(n), policy_number: `POL-${n}`, expires_on, premium_amount: 9000, insurance_type: "Motor",
  client_id: uuid(100 + n), client_name, client_phone: "98765 43210"
});
const ended = renewal(1, "Asha", "2026-12-20");
const ending = renewal(2, "Bilal", "2027-01-15");

let api: ReturnType<typeof fakeDataApi>;
const row = (n: number) => api.tables.policies.find(({ id }) => id === uuid(n))!;

describe("renewals", () => {
  beforeEach(() => {
    refresh.mockReset();
    api = fakeDataApi({ policies: [ended, ending].map(({ policy_id, expires_on }) => ({ id: policy_id, expires_on, renewal_closed_for: null })) });
  });
  afterEach(() => vi.unstubAllGlobals());

  describe("on Today", () => {
    const show = async (list: OpenRenewal[]) => {
      api.functions.open_renewals = () => list;
      return render(await RenewalLine({ today: TODAY }));
    };

    it.each([
      ["one that ends", [ending], "1 policy ends soon, on 15 Jan 2027."],
      ["several", [ended, ending, renewal(3, "Chitra", "2027-02-01")], "2 policies end soon, the next on 15 Jan 2027. 1 ended without a renewal."],
      ["one that ended", [ended], "1 ended without a renewal."]
    ])("counts %s", async (_name, list, words) => {
      await show(list);
      expect(screen.getByText((_text, element) => element?.tagName === "P")).toHaveTextContent(words);
      expect(screen.getByRole("link", { name: "See renewals" })).toHaveAttribute("href", "/policies?view=ending");
    });

    it("takes no room when nothing ends, and says when it could not look", async () => {
      const { container, unmount } = await show([]);
      expect(container).toBeEmptyDOMElement();
      unmount();
      api.failure = { status: 500, body: '{"code":"XX000","message":"out of memory"}' };
      await show([]);
      expect(screen.getByRole("alert")).toHaveTextContent("Could not look for policies that end.");
    });
  });

  describe("the list", () => {
    const show = () => render(<ToastProvider><RenewalList renewals={[ended, ending]} today={TODAY} /></ToastProvider>);

    it("says what ended and what ends, and leads to the policy that follows", () => {
      show();
      expect(screen.getByText("Ended 20 Dec 2026")).toHaveClass("is-late");
      expect(screen.getByText("Ends 15 Jan 2027")).not.toHaveClass("is-late");
      expect(screen.getByRole("link", { name: "Renew Motor POL-2 of Bilal" })).toHaveAttribute("href", `/policies/${uuid(2)}/renew`);
    });

    it("takes a policy off the list, and back again with Undo", async () => {
      show();
      await userEvent.click(screen.getByRole("button", { name: "Bilal does not renew Motor POL-2" }));
      await waitFor(() => expect(row(2).renewal_closed_for).toBe("2027-01-15"));
      expect(row(1).renewal_closed_for).toBeNull();

      await userEvent.click(screen.getByRole("button", { name: "Undo" }));
      await waitFor(() => expect(row(2).renewal_closed_for).toBeNull());
      expect(await screen.findByText("Motor POL-2 of Bilal is on the list again.")).toBeInTheDocument();
      expect(refresh).toHaveBeenCalledTimes(2);
    });

    it("says so when the policy was changed in the meantime", async () => {
      show();
      row(2).expires_on = "2028-01-15";
      await userEvent.click(screen.getByRole("button", { name: "Bilal does not renew Motor POL-2" }));
      expect(await screen.findByText("Motor POL-2 of Bilal was changed or deleted in the meantime. Nothing was saved.")).toBeInTheDocument();
      expect(row(2).renewal_closed_for).toBeNull();
    });

    it("does not claim that nothing was saved when the answer was lost", async () => {
      show();
      api.losesAnswers = true;
      await userEvent.click(screen.getByRole("button", { name: "Bilal does not renew Motor POL-2" }));
      expect(await screen.findByText(/^Not sure whether Motor POL-2 of Bilal left the list\./)).toBeInTheDocument();
      api.losesAnswers = false;
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
      await waitFor(() => expect(row(2).renewal_closed_for).toBeNull());
    });
  });
});
