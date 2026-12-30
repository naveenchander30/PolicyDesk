// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "./proxy";

const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function visit(path: string, { expiresAt }: { expiresAt?: number } = {}) {
  const request = new NextRequest(`https://policydesk.example${path}`);

  if (expiresAt) {
    const session = {
      access_token: `${base64({ alg: "HS256", typ: "JWT" })}.${base64({ sub: "agent", exp: expiresAt })}.c2lnbmF0dXJl`,
      refresh_token: "renew-me",
      token_type: "bearer",
      expires_at: expiresAt
    };
    request.cookies.set("sb-project-auth-token", `base64-${base64(session)}`);
  }

  return proxy(request);
}

const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;
const oneHourAgo = () => Math.floor(Date.now() / 1000) - 3600;

describe("proxy", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sees every page, but no picture or script", () => {
    const guarded = (path: string) => new RegExp(`^${config.matcher[1]}$`).test(path);

    expect(config.matcher).toContain("/");
    expect(["/today", "/insurance-types", "/a-page-added-later", "/icon.svg/clients", "/icons/512.png/clients"].filter(guarded)).toHaveLength(5);
    expect(["/", "/_next/static/chunks/main.js", "/favicon.ico", "/icon.svg", "/apple-icon.png", "/opengraph-image.png", "/manifest.webmanifest", "/icons/512.png"].filter(guarded)).toHaveLength(0);
  });

  it("asks a signed-out visitor to sign in and remembers the page", async () => {
    const response = await visit("/payments?view=overdue");

    expect(response.headers.get("location")).toBe(
      "https://policydesk.example/login?redirect=%2Fpayments%3Fview%3Doverdue"
    );
  });

  it("shows the start page and the pages for a forgotten password to everyone", async () => {
    for (const path of ["/", "/forgot-password?problem=link", "/reset-password"]) {
      expect((await visit(path)).headers.get("location")).toBeNull();
    }
    expect((await visit("/reset-password/more")).headers.get("location")).toContain("/login");
  });

  it("says on every answer what a page may load, with a new nonce each time", async () => {
    const policies = [];
    for (const path of ["/", "/login", "/today"]) {
      const policy = (await visit(path)).headers.get("content-security-policy")!;
      expect(policy).toContain("connect-src 'self' https://project.supabase.co;");
      expect(policy).toContain("frame-ancestors 'none'");
      expect(policy).not.toContain("unsafe-eval");
      policies.push(policy.match(/'nonce-([\w+/=]{40,})'/)![1]);
    }
    expect(new Set(policies).size).toBe(3);
  });

  it("marks a renewed session so that it is never sent over plain http", async () => {
    const session = { access_token: "a.b.c", refresh_token: "newer", token_type: "bearer", expires_in: 3600, user: { id: "agent" } };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(session)));
    const cookies = (await visit("/clients", { expiresAt: oneHourAgo() })).headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    expect(cookies.every((cookie) => cookie.includes("Secure"))).toBe(true);
  });

  it("does not let in a session that Supabase rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "bad_jwt", message: "invalid JWT" }, { status: 403 })));

    const response = await visit("/clients", { expiresAt: inOneHour() });

    expect(response.headers.get("location")).toBe("https://policydesk.example/login?redirect=%2Fclients");
  });

  it("says that the server is down instead of asking for the password", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {}); // the library reports every attempt
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));

    const visiting = visit("/clients", { expiresAt: oneHourAgo() });
    await vi.advanceTimersByTimeAsync(6000);
    const response = await visiting;

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toContain("You are still signed in.");
  });
});
