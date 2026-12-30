// @vitest-environment node

import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createToken } from "../../../demo/supabase";

const own = generateKeyPairSync("ec", { namedCurve: "P-256" });
const foreign = generateKeyPairSync("ec", { namedCurve: "P-256" });
const ownKey = { ...own.publicKey.export({ format: "jwk" }), kid: "key-of-the-stand-in", alg: "ES256", use: "sig", key_ops: ["verify"] };
const now = () => Math.floor(Date.now() / 1000);

let keys: object[] | null;
const calls: string[] = [];
let renewal: () => Response;

function cookiesWith(privateKey: KeyObject, lifetime: number) {
  const expires_at = now() + lifetime;
  const session = { access_token: createToken({ sub: "agent", exp: expires_at }, privateKey), refresh_token: "renew", token_type: "bearer", expires_in: 3600, expires_at, user: { id: "agent" } };
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  // A long session is split.
  return [{ name: "theme", value: "dark" }, { name: "sb-project-auth-token.1", value: value.slice(200) }, { name: "sb-project-auth-token.0", value: value.slice(0, 200) }];
}

let load: () => Promise<typeof import("./session")>;
beforeEach(() => {
  // The keys are remembered between requests.
  vi.resetModules();
  load = () => import("./session");
  keys = [ownKey];
  calls.length = 0;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const { pathname } = new URL(String(input));
    calls.push(pathname);
    if (pathname.endsWith("jwks.json")) return keys ? Response.json({ keys }) : new Response("", { status: 500 });
    return renewal();
  });
  return () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  };
});

describe("a session that has to be renewed", () => {
  it("is kept when the project has signed it", async () => {
    const cookies = cookiesWith(own.privateKey, -60);
    expect(await (await load()).withoutForgedSession(cookies)).toEqual(cookies);
  });

  it("is left out when somebody made it up, and everything else stays", async () => {
    const { withoutForgedSession } = await load();
    const theme = [{ name: "theme", value: "dark" }];
    expect(await withoutForgedSession(cookiesWith(foreign.privateKey, -60))).toEqual(theme);
    expect(await withoutForgedSession([...theme, { name: "sb-project-auth-token", value: "base64-nonsense" }])).toEqual(theme);
    // The keys are asked for once, however many come.
    await Promise.all(Array.from({ length: 20 }, () => withoutForgedSession(cookiesWith(foreign.privateKey, -60))));
    expect(calls).toHaveLength(1);
  });

  it("is kept when nobody can tell", async () => {
    const cookies = cookiesWith(own.privateKey, -60);
    for (const answer of [null, []]) {
      keys = answer;
      expect(await (await load()).withoutForgedSession(cookies)).toEqual(cookies);
    }
  });
});

it("asks for nothing while a session is fresh", async () => {
  const cookies = cookiesWith(foreign.privateKey, 3600);
  expect(await (await load()).withoutForgedSession(cookies)).toEqual(cookies);
  expect(calls).toEqual([]);
});

it("keeps the session when too many were renewed at once", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  renewal = () => Response.json({ code: 429, error_code: "over_request_rate_limit", msg: "Too many" }, { status: 429 });
  const setAll = vi.fn();
  const { createSessionClient } = await load();
  const cookies = cookiesWith(own.privateKey, -60);
  let isDone = false;
  const asking = createSessionClient({ getAll: () => cookies, setAll }, true).auth.getSession().finally(() => (isDone = true));
  // The library tries again with longer and longer pauses.
  while (!isDone) {
    await vi.advanceTimersByTimeAsync(1000);
    await new Promise(setImmediate);
  }
  const { error } = await asking;
  vi.useRealTimers();
  expect(error?.name).toBe("AuthRetryableFetchError");
  expect(setAll).not.toHaveBeenCalled();
});
