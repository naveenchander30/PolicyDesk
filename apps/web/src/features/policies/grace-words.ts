import type { Grace } from "@policydesk/shared/grace";

/** A few words for lists, next to how late the payment is. The full sentence is on the page of the policy. */
export function graceInShort(grace: Grace): string | null {
  if (grace.state === "over") return grace.days === 0 ? "usually no extra time" : "extra time is over";
  if (grace.state !== "running") return null;
  if (grace.daysLeft === 0) return "last day to pay late";
  return grace.daysLeft === 1 ? "1 day left to pay late" : `${grace.daysLeft} days left to pay late`;
}

type Late = { due_date: string; grace: Grace };

const RANK: Record<Grace["state"], number> = { running: 0, unknown: 1, fine: 1, over: 2 };

/**
 * The most urgent first: whoever can still pay in time, with the fewest days left. Then whatever has no known rule,
 * longest late first, and at the end what is probably too late already, latest first.
 */
export function byUrgency(a: Late, b: Late): number {
  const rank = RANK[a.grace.state] - RANK[b.grace.state];
  if (rank !== 0) return rank;
  if (a.grace.state === "running" && b.grace.state === "running" && a.grace.daysLeft !== b.grace.daysLeft) {
    return a.grace.daysLeft - b.grace.daysLeft;
  }
  if (a.grace.state === "over" && b.grace.state === "over" && a.grace.until !== b.grace.until) {
    return b.grace.until.localeCompare(a.grace.until);
  }
  return a.due_date.localeCompare(b.due_date);
}
