import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast-context";
import { fakeDataApi, uuid } from "@/test/fake-data-api";
import type { CommissionGap, CommissionMonth, ReceivedEntry, SavedRate } from "./commission";
import { CommissionResults } from "./commission-results";
import { lastMonths, monthsOf, parsePercent, rateFor, rateInWords } from "./commission-words";
import { PolicyCommission } from "./policy-commission";
import { RateList } from "./rate-list";

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [] }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const acme = { id: uuid(1), name: "Acme" };
const motor = { id: uuid(20), name: "Motor", created_at: "2026-01-01" };
const rate = (n: number, facts: Partial<SavedRate>): SavedRate => ({
  id: uuid(n), policy_id: null, insurer_id: acme.id, insurance_type_id: null, first_year_rate: 15, renewal_rate: 5, gst_percent: 0, ...facts
});
const months = lastMonths("2026-12-28");
const entry: ReceivedEntry = {
  id: uuid(5), insurer_id: acme.id, received_on: "2026-12-05", for_month: "2026-11-01", amount: 900, tds: 18, notes: null, insurers: { name: "Acme" }
};
const gap = (n: number, missing: CommissionGap["missing"], paid_on = "2026-12-01"): CommissionGap => ({
  payment_id: uuid(n), policy_id: uuid(100 + n), policy_number: `POL-${n}`, client_id: uuid(200 + n), client_name: `Client ${n}`,
  insurance_type: "Motor", insurer_name: null, paid_on, amount_paid: 1000, missing
});

let api: ReturnType<typeof fakeDataApi>;
let summary: CommissionMonth[];
let gaps: CommissionGap[];
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-28T06:00:00Z"), toFake: ["Date"] });
  summary = [];
  gaps = [];
  api = fakeDataApi({ insurers: [acme], commission_rates: [], commission_received: [{ ...entry }] });
  api.functions.commission_summary = () => summary;
  api.functions.commission_gaps = () => gaps;
  api.functions.apply_commission_rates = () => 3;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("words and choices", () => {
  it("knows the months across a year, and puts the earlier one first", () => {
    expect(lastMonths("2027-02-10", 4)).toEqual(["2027-02-01", "2027-01-01", "2026-12-01", "2026-11-01"]);
    expect(monthsOf("2026-12", "2026-10", months)).toEqual({ from: "2026-10-01", until: "2026-12-01" });
    expect(monthsOf("nonsense", undefined, months)).toEqual({ from: "2026-07-01", until: "2026-12-01" });
  });

  it.each([["12.5", 12.5], ["12.5 %", 12.5], ["0", 0], ["12,5", null], ["-1", null], ["", null]])("reads %j as a percentage", (text, value) => {
    expect(parsePercent(text)).toBe(value);
  });

  it("uses the most exact rate for a policy", () => {
    const policy = { id: uuid(50), insurer_id: acme.id, insurance_type_id: motor.id };
    const general = rate(1, {});
    const forMotor = rate(2, { insurance_type_id: motor.id });
    const own = rate(3, { insurer_id: null, policy_id: policy.id });
    expect(rateFor([general, forMotor, own], policy)).toBe(own);
    expect(rateFor([general, forMotor], policy)).toBe(forMotor);
    expect(rateFor([general, forMotor], { ...policy, insurance_type_id: uuid(99) })).toBe(general);
    expect(rateFor([general], { ...policy, insurer_id: null })).toBeUndefined();
    expect(rateInWords(rate(4, { gst_percent: 18 }))).toBe("15% in the first year, 5% after that, with 18% GST in the premiums");
  });
});

describe("the commission page", () => {
  const show = async () =>
    render(<ToastProvider>{await CommissionResults({ from: "2026-11-01", until: "2026-12-01", months })}</ToastProvider>);

  it("compares what is expected and what came in, the latest month first and without alarm", async () => {
    const month = (day: string, difference: number): CommissionMonth => ({
      insurer_id: acme.id, insurer_name: "Acme", month: day, premiums: 4, expected: 1000, received: 1000 + difference, tds: 18, difference
    });
    summary = [month("2026-11-01", 0), month("2026-12-01", -1000)];
    await show();
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["Dec 2026", "Nov 2026", "What came in"]);
    const december = within(screen.getByRole("region", { name: "Dec 2026" }));
    expect(december.getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["Acme", "4", "₹1,000", "₹0", "₹18", "₹1,000 less than expected"]);
    expect(december.getByText("₹1,000 less than expected")).not.toHaveClass("is-late");
  });

  it("says that the expected amount is too low while something is missing, and updates what is known by now", async () => {
    gaps = [gap(11, "rate"), gap(12, "outdated", "2026-12-10"), gap(13, "outdated", "2026-11-20")];
    await show();
    expect(screen.getByText(/The commission of 3 paid premiums is not known, so the expected amount is too low/)).toBeInTheDocument();
    expect(screen.getByText("There is no rate for this insurer.")).toBeInTheDocument();
    await press("Update 2 premiums that have a rate now");
    expect(await screen.findByText("Noted the commission of 3 premiums.")).toBeInTheDocument();
    expect(api.requests.at(-1)!.body).toEqual({ p_since: "2026-11-20", p_replace: false });
  });

  it("adds what came in, also a minus, and refuses what cannot be right", async () => {
    await show();
    await press("Add what came in");
    type("Commission before TDS (₹)", "500");
    type("TDS (₹)", "600");
    await press("Save");
    expect(screen.getByLabelText("TDS (₹)")).toBeInvalid();
    expect(api.tables.commission_received).toHaveLength(1);

    type("Commission before TDS (₹)", "-1,500.50");
    type("TDS (₹)", "");
    await press("Save");
    await waitFor(() => expect(api.tables.commission_received).toHaveLength(2));
    expect(api.tables.commission_received[1]).toMatchObject({ insurer_id: acme.id, for_month: "2026-11-01", received_on: "2026-12-28", amount: -1500.5, tds: 0 });
  });

  it("corrects an entry", async () => {
    await show();
    await press("Edit ₹900 from Acme for Nov 2026");
    type("Commission before TDS (₹)", "950");
    await press("Save");
    await waitFor(() => expect(api.tables.commission_received).toMatchObject([{ id: entry.id, amount: 950, tds: 18 }]));
  });

  it("does not overwrite or delete an entry that was corrected in the meantime", async () => {
    await show();
    api.tables.commission_received[0].amount = 1000;
    await press("Edit ₹900 from Acme for Nov 2026");
    type("TDS (₹)", "20");
    await press("Save");
    expect(await screen.findByText(/It says now: Before TDS: ₹1,000/)).toBeInTheDocument();
    expect(api.tables.commission_received).toMatchObject([{ amount: 1000, tds: 18 }]);
    await press("Load the changes");
    await press("Save");
    await waitFor(() => expect(api.tables.commission_received).toMatchObject([{ amount: 1000, tds: 20 }]));

    await press("Delete ₹900 from Acme for Nov 2026");
    expect(await screen.findByText(/so it was not deleted/)).toBeInTheDocument();
    expect(api.tables.commission_received).toHaveLength(1);
  });

  it("deletes an entry and brings it back with Undo", async () => {
    await show();
    await press("Delete ₹900 from Acme for Nov 2026");
    await waitFor(() => expect(api.tables.commission_received).toEqual([]));
    await press("Undo");
    await waitFor(() => expect(api.tables.commission_received).toMatchObject([{ id: entry.id, amount: 900, for_month: "2026-11-01" }]));
  });

  it("says where to begin", async () => {
    api.tables.insurers = [];
    await show();
    expect(screen.getByRole("link", { name: "Enter insurers and rates" })).toHaveAttribute("href", "/commission/rates");
  });
});

describe("rates", () => {
  const show = (rates: SavedRate[] = []) => render(<ToastProvider><RateList insurers={[acme]} rates={rates} types={[motor]} /></ToastProvider>);

  it("saves a rate and asks what it counts for, with nothing changed unless the agent says so", async () => {
    show();
    await press("Enter the rate of Acme, all insurance");
    type("First year %", "15");
    type("Renewal %", "fifteen");
    await press("Save rate");
    expect(screen.getByLabelText("Renewal %")).toBeInvalid();
    expect(api.tables.commission_rates).toEqual([]);

    type("Renewal %", "5 %");
    await press("Save rate");
    expect(await screen.findByText(/It counts for premiums paid from now on/)).toBeInTheDocument();
    // The browser's own id is left to the database here.
    expect(api.tables.commission_rates).toMatchObject([{ insurer_id: acme.id, insurance_type_id: null, first_year_rate: 15, renewal_rate: 5, gst_percent: 0 }]);
    expect(screen.getByRole("radio", { name: "No, only from now on" })).toBeChecked();
    await press("Done");
    expect(api.requests.some(({ table }) => table === "apply_commission_rates")).toBe(false);
  });

  it("replaces earlier commission only with a day, and says that it is for all insurers", async () => {
    show([rate(1, {})]);
    await press("Change the rate of Acme, all insurance");
    await press("Save rate");
    await userEvent.click(await screen.findByRole("radio", { name: "Also replace what was noted" }));
    expect(screen.getByText(/for all insurers, with the rates of today/)).toBeInTheDocument();
    await press("Done");
    expect(screen.getByText("Choose a day that is not after today.")).toHaveAttribute("role", "alert");
    type("Premiums paid since", "2026-04-01");
    await press("Done");
    expect(await screen.findByText("Noted the commission of 3 premiums.")).toBeInTheDocument();
    expect(api.requests.at(-1)!.body).toEqual({ p_since: "2026-04-01", p_replace: true });
  });

  it("does not overwrite a rate that was changed in the meantime", async () => {
    api.tables.commission_rates = [{ ...rate(1, {}), first_year_rate: 12 }];
    show([rate(1, {})]);
    await press("Change the rate of Acme, all insurance");
    type("Renewal %", "6");
    await press("Save rate");
    expect(await screen.findByText(/It says now: First year: 12%/)).toBeInTheDocument();
    expect(api.tables.commission_rates[0]).toMatchObject({ first_year_rate: 12, renewal_rate: rate(1, {}).renewal_rate });
    await press("Load the changes");
    expect(screen.getByLabelText("First year %")).toHaveValue("12");
    expect(screen.getByLabelText("Renewal %")).toHaveValue("6");
  });

  it("adds another rate for one type of insurance", async () => {
    api.tables.commission_rates = [{ ...rate(1, {}) }];
    show([rate(1, {})]);
    await press("Another rate of Acme for one type");
    await userEvent.selectOptions(screen.getByRole("combobox"), "Motor");
    expect(screen.getByLabelText("First year %")).toHaveValue("15");
    type("First year %", "20");
    await press("Save rate");
    await waitFor(() => expect(api.tables.commission_rates[1]).toMatchObject({ insurance_type_id: motor.id, first_year_rate: 20 }));
    expect(api.tables.commission_rates[0]).toMatchObject({ insurance_type_id: null, first_year_rate: 15 });
  });

  it("adds an insurer once", async () => {
    show();
    type("New insurer", "acme");
    await press("Add insurer");
    expect(screen.getByText("acme is in the list already.")).toHaveAttribute("role", "alert");
    type("New insurer", "Kaveri General");
    await press("Add insurer");
    await waitFor(() => expect(api.tables.insurers).toHaveLength(2));
  });

  it("says on a policy which rate counts, and gives it one of its own", async () => {
    render(<ToastProvider><PolicyCommission policyId={uuid(50)} insurerName="Acme" rate={rate(1, {})} /></ToastProvider>);
    expect(screen.getByText(/15% in the first year, 5% after that\. As for Acme\./)).toBeInTheDocument();
    await press("Use another rate here");
    type("Renewal %", "7.5");
    await press("Save rate");
    await waitFor(() => expect(api.tables.commission_rates).toMatchObject([{ policy_id: uuid(50), renewal_rate: 7.5 }]));
    expect(api.tables.commission_rates[0]).not.toHaveProperty("insurer_id");
  });
});
