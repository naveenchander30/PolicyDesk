import { dayInIndia, formatDate } from "./dates";
import { fill, TEXTS } from "./texts";

type EndingPolicy = { client_name: string; insurance_type: string; policy_number?: string | null; expires_on: string };

/** The ready text for a client whose policy ends, for the agent to change and send. */
export function renewalText(policy: EndingPolicy, today: string = dayInIndia()): string {
  const texts = TEXTS.renewal;
  const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
  const number = oneLine(policy.policy_number ?? "");
  return fill(policy.expires_on < today ? texts.messageEnded : texts.message, {
    name: oneLine(policy.client_name),
    policy: fill(number ? texts.policyWithNumber : texts.policy, { type: oneLine(policy.insurance_type), number }),
    day: formatDate(policy.expires_on)
  });
}
