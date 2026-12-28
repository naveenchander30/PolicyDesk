import { describe, expect, it } from "vitest";
import { graceOf, graceText, usualGraceDays } from "./grace";
import { checkPolicy } from "./policy-check";
import { renewalText } from "./renewal";
import { TEXTS } from "./texts";

describe("checkPolicy", () => {
  const complete = { auto_instalments: true, premium_amount: 1, frequency: "monthly", due_date: "2026-12-05", starts_on: "2026-12-01", expires_on: "2027-12-01" };

  it("asks for what instalments need, and only then", () => {
    expect(checkPolicy(complete)).toEqual({});
    expect(checkPolicy({})).toEqual({});
    expect(Object.keys(checkPolicy({ auto_instalments: true }))).toEqual(["premium_amount", "frequency", "due_date"]);
  });

  it("finds dates in the wrong order", () => {
    expect(checkPolicy({ starts_on: "2027-01-02", expires_on: "2027-01-01" })).toEqual({ expires_on: TEXTS.policy.endBeforeStart });
    // On the day the policy ends, no further premium is due.
    expect(checkPolicy({ ...complete, due_date: "2027-12-01" })).toEqual({ due_date: TEXTS.policy.firstDayAfterEnd });
    expect(checkPolicy({ ...complete, last_premium_on: "2026-12-04" })).toEqual({ last_premium_on: TEXTS.policy.lastDayBeforeFirst });
    expect(checkPolicy({ ...complete, last_premium_on: "2026-12-05" })).toEqual({});
  });
});

describe("renewalText", () => {
  const policy = { client_name: " Asha\nRao ", insurance_type: "Motor", policy_number: "M-1", expires_on: "2027-01-10" };

  it("names the policy and the day, before and after it", () => {
    expect(renewalText(policy, "2027-01-10")).toBe(
      "Hello Asha Rao, your Motor policy M-1 ends on 10 Jan 2027. Shall we renew it? Please reply, so that your cover continues without a gap."
    );
    expect(renewalText({ ...policy, policy_number: null }, "2027-01-11")).toBe(
      "Hello Asha Rao, your Motor policy ended on 10 Jan 2027. If it was not renewed, please contact me soon."
    );
  });
});

describe("grace period", () => {
  it.each([
    ["life", "monthly", 15], ["life", "quarterly", 30], ["life", "half_yearly", 30], ["life", "yearly", 30],
    ["health", "monthly", 15], ["health", "yearly", 30], ["motor", "yearly", 0], ["motor", null, 0],
    ["life", "single", null], ["life", null, null], ["other", "yearly", null], [null, "yearly", null]
  ])("knows the usual days for %s, %s", (category, frequency, days) => {
    expect(usualGraceDays(category, frequency)).toBe(days);
  });

  const life = { frequency: "monthly", insurance_types: { category: "life" } };
  const due = (due_date: string | null, facts = {}) => ({ status: "pending", amount_due: 100, amount_paid: 0, due_date, ...facts });

  it.each([
    ["2026-12-28", "fine", null],
    ["2026-12-27", "running", "Usually 14 days left to pay, until 11 Jan 2027."],
    ["2026-12-14", "running", "Usually 1 day left to pay, until 29 Dec 2026."],
    ["2026-12-13", "running", "Today is usually the last day to pay."],
    ["2026-12-12", "over", "The usual extra time to pay ended on 27 Dec 2026. The policy may have lapsed. Ask the insurer."]
  ])("counts the days for a premium due %s", (day, state, text) => {
    const grace = graceOf(life, [due(day)], "2026-12-28");
    expect(grace.state).toBe(state);
    expect(graceText(grace)).toBe(text);
  });

  it("counts from the oldest premium that is not paid", () => {
    const paid = due("2026-01-01", { status: "paid", amount_paid: 100 });
    expect(graceOf(life, [due("2026-12-20"), paid, due(null), due("2026-12-15")], "2026-12-28")).toMatchObject({ until: "2026-12-30", daysLeft: 2 });
    expect(graceOf(life, [paid], "2026-12-28")).toEqual({ state: "fine" });
  });

  it("puts the agent's own number first, also when it is zero", () => {
    expect(graceOf({ ...life, grace_days: 0 }, [due("2026-12-27")], "2026-12-28")).toMatchObject({ state: "over" });
    expect(graceOf({ grace_days: 7, insurance_types: {} }, [due("2026-12-27")], "2026-12-28")).toMatchObject({ until: "2027-01-03" });
  });

  it("does not guess when there is no rule, and says that motor has no extra time", () => {
    expect(graceText(graceOf({ insurance_types: { category: "other" } }, [due("2026-12-27")], "2026-12-28"))).toBe(TEXTS.grace.unknown);
    expect(graceText(graceOf({ insurance_types: { category: "motor" } }, [due("2026-12-27")], "2026-12-28"))).toMatch(/usually no extra time.*27 Dec 2026/);
  });
});
