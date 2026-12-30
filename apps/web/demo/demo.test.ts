// @vitest-environment node
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Servers, startClientBook } from "./start";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 90_000 });

const agent = { email: "demo@example.test", password: "demo-password" };
let servers: Servers;
const log = vi.spyOn(console, "log").mockImplementation(() => {});
const signIn = async (password = agent.password) => {
  const db = createClient(servers.settings.NEXT_PUBLIC_SUPABASE_URL, servers.settings.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  return { db, ...(await db.auth.signInWithPassword({ email: agent.email, password })) };
};

beforeAll(async () => {
  servers = await startClientBook({ port: 40_000 + (process.pid % 10_000) * 2, agent });
});
afterAll(() => servers?.stop());

describe("the demo", () => {
  it("has clients with late, coming and paid premiums, on whatever day it is started", async () => {
    const { db } = await signIn();
    const { data: open } = await db.from("payments").select("due_date, amount_due, amount_paid").neq("status", "paid");
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    expect(open!.filter(({ due_date }) => due_date < today)).toHaveLength(4);
    expect(open!.filter(({ due_date }) => due_date >= today).length).toBeGreaterThan(5);
    expect(open!.filter(({ amount_paid }) => amount_paid > 0)).toHaveLength(1);
  });

  it("belongs to nobody real and shows nothing to a visitor", async () => {
    const { db } = await signIn();
    const { data: clients } = await db.from("clients").select("phone, email");
    for (const { phone, email } of clients!) {
      expect(phone).toMatch(/^\+91 10000 \d{5}$/);
      expect(email).toMatch(/@example\.test$/);
    }
    const visitor = createClient(servers.settings.NEXT_PUBLIC_SUPABASE_URL, servers.settings.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    expect((await visitor.from("clients").select("id")).data).toBeNull();
  });

  it("keeps files, and shows the link for a new password instead of mailing it", async () => {
    const { db, data: { user } } = await signIn();
    const path = `${user!.id}/${crypto.randomUUID()}`;
    const folder = db.storage.from("policy-files");
    expect((await folder.upload(path, new Blob(["%PDF-demo"], { type: "application/pdf" }))).error).toBeNull();
    const { data: link } = await folder.createSignedUrl(path, 60, { download: "Zoë.pdf" });
    const file = await fetch(link!.signedUrl);
    expect(await file.text()).toBe("%PDF-demo");
    expect(file.headers.get("content-disposition")).toContain("Zo%C3%AB.pdf");

    await db.auth.resetPasswordForEmail(agent.email, { redirectTo: "http://localhost:3000/api/auth/callback" });
    const token = /http:\/\/localhost:3000\/api\/auth\/callback\?token_hash=([\w-]+)&type=recovery/.exec(String(log.mock.lastCall))![1];
    expect((await db.auth.verifyOtp({ type: "recovery", token_hash: token })).error).toBeNull();
    expect((await db.auth.verifyOtp({ type: "recovery", token_hash: token })).error).not.toBeNull();
    expect((await db.auth.signInWithPassword(agent)).error).toBeNull();
    expect((await db.auth.updateUser({ password: "another-password" })).error).toBeNull();
    expect((await signIn()).error).not.toBeNull();
    expect((await signIn("another-password")).error).toBeNull();
  });

  it("goes on after a request that cannot be read", async () => {
    const { NEXT_PUBLIC_SUPABASE_URL: url } = servers.settings;
    expect((await fetch(`${url}/auth/v1/token`, { method: "POST", body: "not JSON" })).status).toBe(400);
    expect((await fetch(`${url}/auth/v1/.well-known/jwks.json`)).status).toBe(200);
  });
});
