import { expect, it } from "vitest";
import { matchesPolicy } from "./policy-search";

it("matches references and company names without separators, and keeps names distinct", () => {
  const policy = { clients: { name: "Meera Shah", customer_id: "TN-007" }, insurers: { name: "Sun Cover" },
    insurance_types: { name: "Motor" } };
  for (const text of ["tn007", "SUNcover", "motor", "shah"]) expect(matchesPolicy(policy, text)).toBe(true);
  expect(matchesPolicy(policy, "Asha")).toBe(false);
});
