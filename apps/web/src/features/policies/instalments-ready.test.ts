import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { instalmentsReady } from "./instalments-ready.server";

const rpc = vi.fn();
let agent: string | undefined;
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getClaims: async () => ({ data: agent ? { claims: { sub: agent } } : null }) },
    rpc
  })
}));

describe("instalmentsReady", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-28T06:00:00Z"), toFake: ["Date"] });
    rpc.mockReset().mockResolvedValue({ data: 2, error: null });
  });
  afterEach(() => vi.useRealTimers());

  it("creates them once a day for each agent, by the day in India", async () => {
    agent = "one";
    await instalmentsReady();
    await instalmentsReady();
    expect(rpc.mock.calls).toEqual([["ensure_instalments"]]);

    agent = "two";
    await instalmentsReady();
    expect(rpc).toHaveBeenCalledTimes(2);

    // Half past midnight in India, and still the 28th in UTC.
    vi.setSystemTime(new Date("2026-12-28T19:00:00Z"));
    await instalmentsReady();
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("says when it failed, and tries again the next time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    agent = "three";
    rpc.mockResolvedValueOnce({ data: null, error: { message: "no answer" } });
    expect(await instalmentsReady()).toBe(false);
    expect(await instalmentsReady()).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("does nothing without a signed-in agent", async () => {
    agent = undefined;
    expect(await instalmentsReady()).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });
});
