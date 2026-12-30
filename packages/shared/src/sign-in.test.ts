import { afterEach, describe, expect, it, vi } from "vitest";
import { googleProblem, readSignInWays } from "./sign-in";

const PROJECT = { url: "https://project.supabase.co", anonKey: "public-key" };
const answer = (response: () => Response) => vi.stubGlobal("fetch", vi.fn(async () => response()));

afterEach(() => vi.unstubAllGlobals());

describe("the ways to sign in", () => {
  it("are what the project says", async () => {
    answer(() => Response.json({ external: { email: false, google: true } }));
    expect(await readSignInWays(PROJECT)).toEqual({ password: false, google: true });
    expect(fetch).toHaveBeenCalledWith("https://project.supabase.co/auth/v1/settings", { headers: { apikey: "public-key" } });
    answer(() => Response.json({ external: { email: true, google: true } }));
    expect(await readSignInWays(PROJECT)).toEqual({ password: true, google: true });
  });

  it("are not guessed when there is no usable answer", async () => {
    for (const response of [
      () => Response.json({ message: "no" }, { status: 500 }),
      () => new Response("<html>"),
      () => { throw new TypeError("fetch failed"); }
    ]) {
      answer(response);
      expect(await readSignInWays(PROJECT)).toBeNull();
    }
  });
});

describe("what comes back from Google", () => {
  const problem = (query: string) => googleProblem(new URLSearchParams(query));
  it("says in words why it did not work, and never repeats what the address says", () => {
    expect(problem("code=abc")).toBeNull();
    expect(problem("error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed")).toContain("may not use PolicyDesk");
    expect(problem("error=server_error&error_code=identity_already_exists")).toContain("another account in PolicyDesk");
    expect(problem("error=access_denied&error_description=Call+555")).toBe("Signing in with Google was not finished. Try again.");
  });
});
