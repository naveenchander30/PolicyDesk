import type { Grace } from "@policydesk/shared/grace";
import { describe, expect, it } from "vitest";
import { byUrgency, graceInShort } from "./grace-words";

const running = (daysLeft: number): Grace => ({ state: "running", until: "2027-01-01", daysLeft });

describe("the time to pay late", () => {
  it.each<[Grace, string | null]>([
    [running(8), "8 days left to pay late"],
    [running(1), "1 day left to pay late"],
    [running(0), "last day to pay late"],
    [{ state: "over", until: "2026-12-01", days: 30 }, "extra time is over"],
    [{ state: "over", until: "2026-12-01", days: 0 }, "usually no extra time"],
    [{ state: "unknown" }, null],
    [{ state: "fine" }, null]
  ])("says %j in a few words", (grace, words) => {
    expect(graceInShort(grace)).toBe(words);
  });

  it("puts the fewest days left first, what is unknown next, and what is over last with the latest first", () => {
    const over = (until: string): Grace => ({ state: "over", until, days: 30 });
    const sorted = [
      { due_date: "2026-12-26", grace: running(0) },
      { due_date: "2026-11-01", grace: running(3) },
      { due_date: "2026-12-20", grace: running(3) },
      { due_date: "2026-01-01", grace: { state: "unknown" } as Grace },
      { due_date: "2026-06-01", grace: { state: "unknown" } as Grace },
      { due_date: "2026-10-01", grace: over("2026-11-01") },
      { due_date: "2025-01-01", grace: over("2025-02-01") }
    ];
    expect([...sorted].reverse().sort(byUrgency)).toEqual(sorted);
  });
});
