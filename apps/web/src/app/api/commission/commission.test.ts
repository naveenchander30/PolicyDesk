// @vitest-environment node

// Commission and search from the web app's side, with the real database and its access rules.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { applyRates, fetchCommission, fetchInsurers, fetchRates, fetchReceived, type RateFor, rateSaver, saveRate } from "@/features/commission/commission";
import { searchClients } from "@/features/clients/client-search";
import { readTables } from "@/lib/tables/read-table";
import { APP, startChatApp } from "@/test/chat-app";
import { GET } from "./export/route";

vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => app.session }));
const app = await startChatApp();
afterAll(() => app.db.close());

let insurer: string;
const rate = { first_year_rate: 10, renewal_rate: 5, gst_percent: 0 };
const download = (query: string) => GET(new Request(`${APP}/api/commission/export?${query}`));

beforeEach(async () => {
  const client = await app.reset();
  [{ id: insurer }] = (await app.asA("insert into insurers (name) values ('=Acme') returning id")) as { id: string }[];
  const [type] = await app.asA("insert into insurance_types (name) values ('Motor') returning id");
  for (const [number, named] of [["M-1", insurer], ["M-2", null]]) {
    const [policy] = await app.asA(
      "insert into policies (client_id, insurance_type_id, insurer_id, policy_number, starts_on, vehicle_number) values ($1, $2, $3, $4, '2026-10-01', 'KA 01 X 1') returning id",
      [client, type.id, named, number]
    );
    await app.asA("insert into payments (policy_id, amount_due, amount_paid, due_date, paid_on, status) values ($1, 1000, 1000, '2026-12-01', '2026-12-31', 'paid')", [policy.id]);
  }
});

describe("commission", () => {
  it("compares whole months and always says what is missing", async () => {
    const wrong = { ...rate, first_year_rate: 1 };
    const what: RateFor = { insurer_id: insurer, insurance_type_id: null };
    await saveRate(app.session, what, wrong, { isNew: true, saver: rateSaver() });
    // The same again after a lost answer changes nothing, and another one is not saved over it unseen.
    await saveRate(app.session, what, wrong, { isNew: true, saver: rateSaver() });
    await expect(saveRate(app.session, what, rate, { isNew: true, saver: rateSaver() })).rejects.toThrow("First year: 1%");
    await saveRate(app.session, what, rate, { isNew: false, saver: rateSaver(wrong) });
    expect(await fetchRates(app.session)).toMatchObject([{ ...rate, insurer_id: insurer, policy_id: null }]);
    expect(await applyRates(app.session, "2026-12-01")).toBe(1);
    await app.asA("insert into commission_received (insurer_id, received_on, for_month, amount, tds) values ($1, '2027-01-05', '2026-12-01', 90, 1.8)", [insurer]);

    const { months, gaps } = await fetchCommission(app.session, "2026-12-15", "2026-12-15");
    expect(months).toMatchObject([{ month: "2026-12-01", premiums: 1, expected: 100, received: 90, tds: 1.8, difference: -10 }]);
    expect(gaps).toMatchObject([{ policy_number: "M-2", missing: "insurer" }]);
    expect(await fetchReceived(app.session, "2026-12-15", "2026-12-15")).toMatchObject([{ amount: 90, insurers: { name: "=Acme" } }]);
    expect(await fetchInsurers(app.session)).toEqual([{ id: insurer, name: "=Acme" }]);

    const file = await download("from=2026-12&until=2026-12");
    expect(file.headers.get("Content-Disposition")).toContain("policydesk-commission-2026-12-2026-12.xlsx");
    const tables = readTables(new Uint8Array(await file.arrayBuffer()));
    expect(tables.map(({ name, rows }) => [name, rows.length])).toEqual([["Comparison", 2], ["Expected", 2], ["Received", 2], ["Not known", 2]]);
    expect(tables[0].rows[1].cells).toEqual(["2026-12", "=Acme", "1", 100, 90, 1.8, -10]);
  });

  it("gives an error and no file when something is wrong", async () => {
    for (const query of ["", "from=2026-13&until=2026-12", "from=2026-12&until=2026-11"]) expect((await download(query)).status).toBe(400);
    app.database = (request) => (request.url.includes("commission_gaps") ? Response.json({ message: "down" }, { status: 400 }) : undefined);
    expect((await download("from=2026-12&until=2026-12")).status).toBe(502);
    await expect(fetchCommission(app.session, "2026-12-01", "2026-12-01")).rejects.toMatchObject({ message: "down" });
    app.signIn(null);
    expect((await download("from=2026-12&until=2026-12")).status).toBe(401);
  });
});

describe("search", () => {
  it("returns what fits and how many there are", async () => {
    await app.asA("insert into clients (name, phone) values ('Asha B', '1')");
    expect(await searchClients(app.session, "ka01x1")).toMatchObject({ total: 1, clients: [{ name: "Asha", policies: [{ policy_number: "M-1" }, { policy_number: "M-2" }] }] });
    const some = await searchClients(app.session, "asha", 1);
    expect([some.clients.length, some.total]).toEqual([1, 2]);
    expect(await searchClients(app.session, "nobody")).toEqual({ clients: [], total: 0 });
    app.database = () => Response.json({ message: "down" }, { status: 400 });
    await expect(searchClients(app.session, "asha")).rejects.toMatchObject({ message: "down" });
  });
});
