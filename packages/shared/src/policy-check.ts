import { TEXTS } from "./texts";

export type PolicyFacts = {
  premium_amount?: number | null;
  frequency?: string | null;
  /** The first instalment. */
  due_date?: string | null;
  starts_on?: string | null;
  expires_on?: string | null;
  last_premium_on?: string | null;
  auto_instalments?: boolean;
};

export type PolicyProblems = Partial<Record<keyof PolicyFacts, string>>;

/** What is missing or contradicts itself, one text per field. Empty when the policy can be saved. */
export function checkPolicy(policy: PolicyFacts): PolicyProblems {
  const texts = TEXTS.policy;
  const { due_date, starts_on, expires_on, last_premium_on } = policy;
  const problems: PolicyProblems = {};

  if (starts_on && expires_on && expires_on < starts_on) problems.expires_on = texts.endBeforeStart;
  if (!policy.auto_instalments) return problems;

  if (!policy.premium_amount) problems.premium_amount = texts.premiumMissing;
  if (!policy.frequency) problems.frequency = texts.frequencyMissing;
  if (!due_date) problems.due_date = texts.firstDayMissing;
  else if (expires_on && due_date >= expires_on) problems.due_date = texts.firstDayAfterEnd;
  if (due_date && last_premium_on && last_premium_on < due_date) problems.last_premium_on = texts.lastDayBeforeFirst;
  return problems;
}
