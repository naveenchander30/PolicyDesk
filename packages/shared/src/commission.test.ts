import { describe, expect, it } from "vitest";
import { checkCommissionRate, checkCommissionReceived, commissionGapText, differenceText } from "./commission";

describe("commission", () => {
  it("accepts rates from 0 to 100", () => {
    expect(checkCommissionRate({ first_year_rate: 0, renewal_rate: 100, gst_percent: 18 })).toEqual({});
    expect(Object.keys(checkCommissionRate({ first_year_rate: -1, renewal_rate: NaN, gst_percent: null }))).toEqual(["first_year_rate", "renewal_rate", "gst_percent"]);
  });

  const entry = { insurer_id: "i", received_on: "2026-12-10", for_month: "2026-11-01", amount: 100, tds: 2 };
  it.each([
    [{}, []], [{ amount: -5, tds: 0 }, []], [{ tds: 100 }, []],
    [{ insurer_id: null }, ["insurer_id"]], [{ for_month: "2026-11-02" }, ["for_month"]], [{ received_on: "2026-12-29" }, ["received_on"]],
    [{ received_on: "2026-02-30" }, ["received_on"]], [{ amount: 0 }, ["amount"]], [{ amount: null }, ["amount"]],
    [{ tds: 101 }, ["tds"]], [{ tds: -1 }, ["tds"]], [{ tds: null }, ["tds"]], [{ amount: -5, tds: 1 }, ["tds"]]
  ])("checks an entry with %j", (change, fields) => {
    expect(Object.keys(checkCommissionReceived({ ...entry, ...change }, "2026-12-28"))).toEqual(fields);
  });

  it("says what the difference is", () => {
    expect([differenceText(-1500.5), differenceText(20), differenceText(0.1 + 0.2 - 0.3)]).toEqual([
      "₹1,500.50 less than expected", "₹20 more than expected", "As expected"
    ]);
    expect(commissionGapText("insurer")).toBe("The policy has no insurer.");
  });
});
