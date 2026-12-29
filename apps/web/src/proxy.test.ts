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

  it("guards every page except the start page", () => {
    const guarded = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

    expect(["/today", "/insurance-types", "/a-page-added-later", "/icon.svg/clients", "/icons/512.png/clients"].filter(guarded)).toHaveLength(5);
    expect(["/", "/_next/static/chunks/main.js", "/favicon.ico", "/icon.svg", "/apple-icon.png", "/opengraph-image.png", "/manifest.webmanifest", "/icons/512.png"].filter(guarded)).toHaveLength(0);
  });

  it("asks a signed-out visitor to sign in and remembers the page", async () => {
    const response = await visit("/payments?view=overdue");

    expect(response.headers.get("location")).toBe(
      "https://policydesk.example/login?redirect=%2Fpayments%3Fview%3Doverdue"
    );
  });

  it("shows the pages for a forgotten password to everyone", async () => {
    for (const path of ["/forgot-password?problem=link", "/reset-password"]) {
      expect((await visit(path)).headers.get("location")).toBeNull();
    }
    expect((await visit("/reset-password/more")).headers.get("location")).toContain("/login");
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
