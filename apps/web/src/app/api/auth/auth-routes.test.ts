// @vitest-environment node

// The real routes and the real Supabase library. Only the auth server is played.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINK_COOKIE, LINK_INVALID, LINK_SENT, PASSWORD_HELP, PASSWORD_WEAK } from "@/lib/auth/recovery";
import { GET as callback } from "./callback/route";
import { POST as forgot } from "./forgot-password/route";
import { POST as connect } from "./google/route";
import { POST as letPhoneIn } from "./google/phone/route";
import { POST as save } from "./password/route";

const APP = "https://desk.test";
const TOKEN = "pkce_0123456789abcdef0123456789abcdef";
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-proto": "https", host: "desk.test" }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => (value ? jar.set(name, value) : jar.delete(name)),
    delete: ({ name }: { name: string }) => jar.delete(name)
  })
}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (work: () => unknown) => void work() }));

const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const now = () => Math.floor(Date.now() / 1000);

function sessionFrom(method: string, age = 0) {
  const claims = { sub: "agent", exp: now() + 3600, amr: [{ method, timestamp: now() - age }] };
  return {
    access_token: `${base64({ alg: "HS256", typ: "JWT" })}.${base64(claims)}.c2ln`,
    refresh_token: "renew", token_type: "bearer", expires_in: 3600, expires_at: now() + 3600,
    user: { id: "agent", email: "asha@agent.test" }
  };
}

const calls: string[] = [];
let answers: Record<string, () => Response | Promise<Response>>;
const refusal = (status: number, code: string) => () => Response.json({ code: status, error_code: code, msg: code }, { status });

beforeEach(() => {
  jar.clear();
  calls.length = 0;
  answers = {
    "GET /settings": () => Response.json({ external: { email: true, google: true } }),
    "GET /user": () => Response.json({ id: "agent", email: "asha@agent.test" }),
    "PUT /user": () => Response.json({ id: "agent", email: "asha@agent.test" }),
    "POST /logout": () => new Response(null, { status: 204 })
  };
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const { pathname, search } = new URL(String(input));
    const call = `${init?.method ?? "GET"} ${pathname.replace("/auth/v1", "")}`;
    calls.push(call + search);
    if (!answers[call]) throw new Error(`Unexpected: ${call}`);
    return answers[call]();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const post = (body: unknown, origin = APP) =>
  new Request(`${APP}/api`, { method: "POST", headers: { Origin: origin, Host: "desk.test" }, body: JSON.stringify(body) });
const facts = async (response: Response) => ({ status: response.status, body: await response.json() });

describe("asking for a link", () => {
  async function ask(answer: () => Response | Promise<Response>, email = "asha@agent.test") {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    answers["POST /recover"] = answer;
    calls.length = 0;
    const asking = forgot(post({ email }));
    // The library works out a key first, which takes real time.
    while (calls.length === 0) await new Promise(setImmediate);
    // And its answer has to arrive before the clock moves on, also on a slow computer.
    for (let turn = 0; turn < 50; turn++) await new Promise(setImmediate);
    await vi.advanceTimersByTimeAsync(30_000);
    const response = await asking;
    const cookies = response.headers.getSetCookie().map((cookie) => cookie.replace(/flow-\w+/, "flow-…").replace(/=[^;]*/, "=…").replace(/Expires=[^;]*;? ?/, ""));
    return { ...(await facts(response)), cookies };
  }

  it("answers the same, whether or not there is an account", async () => {
    const accepted = await ask(() => Response.json({}));
    expect(accepted).toMatchObject({ status: 200, body: { message: LINK_SENT } });
    expect(accepted.cookies.length).toBeGreaterThan(0);
    expect(accepted.cookies.join()).not.toContain("Max-Age=0");
    expect(accepted.cookies.every((cookie) => cookie.includes("Secure"))).toBe(true);
    // Supabase gives these only when the account exists.
    expect(await ask(refusal(429, "over_email_send_rate_limit"))).toEqual(accepted);
    expect(await ask(refusal(500, "unexpected_failure"))).toEqual(accepted);
    expect(await ask(() => new Promise(() => {}))).toEqual(accepted);
  });

  it("takes the same time, whether or not there is an account", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    for (const answer of [() => Response.json({}), refusal(429, "over_email_send_rate_limit"), () => new Promise<Response>(() => {})]) {
      answers["POST /recover"] = answer;
      let isDone = false;
      const asking = forgot(post({ email: "asha@agent.test" })).then(() => (isDone = true));
      await vi.advanceTimersByTimeAsync(1990);
      expect(isDone).toBe(false);
      await vi.advanceTimersByTimeAsync(20);
      await asking;
    }
  });

  it("says when the server is down, which is the same for everyone", async () => {
    const answer = await ask(() => { throw new TypeError("fetch failed"); });
    expect(answer.status).toBe(503);
    expect(answer.body.error).toContain("Could not reach the server");
  });

  it("sends the link to this site only, and refuses other sites and wrong addresses", async () => {
    await ask(() => Response.json({}));
    expect(calls[0]).toContain(encodeURIComponent(`${APP}/api/auth/callback`));
    calls.length = 0;
    expect((await forgot(post({ email: "asha@agent.test" }, "https://evil.test"))).status).toBe(403);
    expect((await forgot(post({ email: "asha" }))).status).toBe(400);
    expect(calls).toEqual([]);
  });
});

describe("opening the link", () => {
  const open = async (query: string) => {
    const response = await callback(new Request(`${APP}/api/auth/callback?${query}`));
    return `${response.status} ${response.headers.get("Location")}`;
  };

  it("does not use up the link, because mail scanners open it too", async () => {
    expect(await open(`token_hash=${TOKEN}&type=recovery`)).toBe("303 /reset-password");
    expect(jar.get(LINK_COOKIE)).toBe(TOKEN);
    expect(calls).toEqual(["GET /settings"]);
  });

  it("leads nowhere when nobody signs in with a password, because the link could be to somebody else's account", async () => {
    answers["GET /settings"] = () => Response.json({ external: { email: false, google: true } });
    expect(await open(`token_hash=${TOKEN}&type=recovery`)).toBe("303 /login");
    expect(await open("code=abc")).toBe("303 /login");
    expect(jar.size).toBe(0);
  });

  it("exchanges the code of Supabase's own email", async () => {
    jar.set("sb-project-auth-token-code-verifier", `base64-${base64("verifier/recovery")}`);
    answers["POST /token"] = () => Response.json(sessionFrom("recovery"));
    expect(await open("code=abc")).toBe("303 /reset-password");
    expect(calls).toEqual(["GET /settings", "POST /token?grant_type=pkce"]);
    expect(jar.has("sb-project-auth-token")).toBe(true);
  });

  it.each(["", "error=access_denied&error_code=otp_expired", "code=old", `token_hash=${TOKEN}&type=signup`, "token_hash=x&type=recovery"])(
    "asks for a new link after %j",
    async (query) => {
      answers["POST /token"] = refusal(403, "flow_state_not_found");
      expect(await open(query)).toBe("303 /forgot-password?problem=link");
      expect(jar.has(LINK_COOKIE)).toBe(false);
    }
  );
});

describe("saving the new password", () => {
  const signIn = (method: string, age = 0) =>
    jar.set("sb-project-auth-token", `base64-${base64(sessionFrom(method, age))}`);
  const withPassword = (password: unknown = "new password 1") => save(post({ password })).then(facts);

  beforeEach(() => { answers["POST /token"] = () => Response.json(sessionFrom("password")); });

  it("uses the link, saves the password and ends other sessions", async () => {
    jar.set(LINK_COOKIE, TOKEN);
    answers["POST /verify"] = () => Response.json(sessionFrom("otp"));
    expect(await withPassword()).toEqual({ status: 200, body: { email: "asha@agent.test", signedIn: true, othersSignedOut: true } });
    expect(calls.filter((call) => !call.startsWith("GET"))).toEqual([
      "POST /verify", "PUT /user", "POST /token?grant_type=password", "POST /logout?scope=others"
    ]);
    expect(jar.has(LINK_COOKIE)).toBe(false);
  });

  it("changes the password once with a link", async () => {
    signIn("recovery");
    expect((await withPassword()).status).toBe(200);
    expect(await withPassword("new password 2")).toEqual({ status: 410, body: { error: LINK_INVALID } });
    expect(calls.filter((call) => call === "PUT /user")).toHaveLength(1);
  });

  it("ends the session of the link as well when signing in with the new password fails", async () => {
    signIn("recovery");
    answers["POST /token"] = refusal(400, "captcha_failed");
    expect(await withPassword()).toEqual({ status: 200, body: { email: "asha@agent.test", signedIn: false, othersSignedOut: true } });
    expect(calls).toContain("POST /logout?scope=global");
    expect((await withPassword("new password 2")).status).toBe(410);
  });

  it("gives a second try after a weak password, although the link is used up", async () => {
    jar.set(LINK_COOKIE, TOKEN);
    answers["POST /verify"] = () => Response.json(sessionFrom("otp"));
    answers["PUT /user"] = refusal(422, "weak_password");
    expect(await withPassword()).toEqual({ status: 400, body: { error: PASSWORD_WEAK } });
    answers["PUT /user"] = () => Response.json({ id: "agent", email: "asha@agent.test" });
    expect((await withPassword()).status).toBe(200);
  });

  it("refuses an old link, an ordinary session, an old recovery and nobody", async () => {
    const refused = { status: 410, body: { error: LINK_INVALID } };
    expect(await withPassword()).toEqual(refused);
    signIn("password");
    expect(await withPassword()).toEqual(refused);
    signIn("recovery", 3700);
    expect(await withPassword()).toEqual(refused);
    jar.set(LINK_COOKIE, TOKEN);
    answers["POST /verify"] = refusal(403, "otp_expired");
    expect(await withPassword()).toEqual(refused);
    expect(calls).not.toContain("PUT /user");
  });

  it("refuses short and overlong passwords and other sites before anything is used up", async () => {
    jar.set(LINK_COOKIE, TOKEN);
    expect(await withPassword("short")).toEqual({ status: 400, body: { error: PASSWORD_HELP } });
    expect((await withPassword("पासवर्ड".repeat(6))).status).toBe(400);
    expect((await save(post({ password: "new password 1" }, "https://evil.test"))).status).toBe(403);
    expect(calls).toEqual([]);
    expect(jar.has(LINK_COOKIE)).toBe(true);
  });

  it("never reports success without an answer", async () => {
    signIn("recovery");
    answers["PUT /user"] = () => { throw new TypeError("fetch failed"); };
    const answer = await withPassword();
    expect(answer.status).toBe(503);
    expect(answer.body.error).toContain("not confirmed as changed");
  });
});

describe("connecting a Google account", () => {
  const start = async (age: number) => {
    jar.set("sb-project-auth-token", `base64-${base64(sessionFrom("password", age))}`);
    answers["GET /user/identities/authorize"] = () => Response.json({ url: "https://google.test" });
    return facts(await connect(post({})));
  };

  it("needs somebody who has just signed in, not a computer that was left open", async () => {
    expect(await start(60)).toEqual({ status: 200, body: { url: "https://google.test" } });
    const late = await start(2 * 3600);
    expect(late.status).toBe(403);
    expect(late.body.error).toContain("sign in again");
  });
});

describe("letting the phone app in", () => {
  const CHALLENGE = "a".repeat(43);

  it("leads to Google and back to this site, never to an app", async () => {
    const { status, body } = await facts(await letPhoneIn(post({ challenge: CHALLENGE })));
    expect(status).toBe(200);
    const url = new URL(body.url);
    expect(url.origin + url.pathname).toBe("https://project.supabase.co/auth/v1/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ provider: "google", redirect_to: `${APP}/phone/signed-in`, code_challenge: CHALLENGE, code_challenge_method: "s256" });
    expect(jar.has("policydesk-phone")).toBe(true);
  });

  it("refuses other sites and anything that is not from the app", async () => {
    expect((await letPhoneIn(post({ challenge: CHALLENGE }, "https://evil.test"))).status).toBe(403);
    expect((await letPhoneIn(post({ challenge: "x&redirect_to=evil" }))).status).toBe(400);
    expect(jar.size).toBe(0);
  });
});
