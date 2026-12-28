import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { Policy, PolicyWithDetails } from "./policy.types";

/** "Motor POL-1" */
export function policyLabel(policy: Pick<PolicyWithDetails, "policy_number" | "insurance_types">): string {
  return `${policy.insurance_types.name} ${policy.policy_number ?? "(no number)"}`;
}

/** "Premium ₹12,000, signed 15 Dec 2025", which tells policies without a number apart. */
export function policyDetail(policy: Policy): string {
  const signed = policy.signed_on ? `, signed ${formatDate(policy.signed_on)}` : "";
  return `Premium ${formatRupees(policy.premium_amount)}${signed}`;
}
