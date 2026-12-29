// @vitest-environment node

// The real migration files in a real Postgres: searching.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startMessages } from "./message-project";
import type { Run } from "./project";

const { db, publicKey, asA, asB, startOver } = await startMessages({ open: true });
afterAll(() => db.close());

const search = async (query: string, run: Run = asA) =>
  (await run("select name from search_clients($1, 100)", [query])).map(({ name }) => name);

beforeAll(async () => {
  await startOver();
  await asA(`insert into clients (name, phone, email) values
    ('Rao, Meena K.', '+91-99000 11122', 'Meena.Rao@Example.in'), ('सुनीता देवी', '022 2345 6789', null), ('Ashalata', '9000000001', null)`);
  for (const [run, number] of [[asA, "KA 01 AB-1234"], [asB, "KA01AB1234"]] as const) {
    if (run === asB) await asB("insert into clients (name, phone) values ('Bob', '98765 43210')");
    await run("insert into insurance_types (name) values ('Motor')");
    await run(`insert into policies (client_id, insurance_type_id, policy_number, vehicle_number)
      select c.id, t.id, 'POL/2026/00' || length(c.name), case when c.name in ('Asha', 'Bob') then $1 end from clients c, insurance_types t`, [number]);
  }
});

describe("search_clients", () => {
  it.each([
    ["asha", ["Asha", "Ashalata"]],
    ["  A S H A l", ["Ashalata"]],
    ["9876543210", ["Asha"]], ["+91 98765-43210", ["Asha"]], ["098765 43210", ["Asha"]], ["43210", ["Asha"]],
    ["919900011122", ["Rao, Meena K."]],
    ["meena.rao@example", ["Rao, Meena K."]], ["MEENA RAO", ["Rao, Meena K."]], ["rao k", ["Rao, Meena K."]],
    ["ka01ab1234", ["Asha"]], ["KA-01-AB 1234", ["Asha"]], ["ab1234", ["Asha"]],
    ["pol 2026 004", ["Asha"]], ["asha 1234", ["Asha"]],
    ["सुनीता", ["सुनीता देवी"]],
    // Not across two details, and not as a pattern.
    ["asha98765", []], ["%", []], ["a_ha", []], ["", []], [" - ", []], ["nobody", []], ["asha nobody", []]
  ])("finds %j", async (query, expected) => {
    expect(await search(query)).toEqual(expected);
  });

  it("names the policies that fit", async () => {
    const [row] = await asA("select name, policies, total::int from search_clients('KA01')");
    expect(row).toMatchObject({ name: "Asha", total: 1, policies: [{ policy_number: "POL/2026/004", vehicle_number: "KA 01 AB-1234", insurance_type: "Motor" }] });
    expect((await asA("select policies from search_clients('Asha', 1)"))[0].policies).toEqual([]);
  });

  it("says how many there are when it does not show all", async () => {
    expect(await asA("select total::int from search_clients('pol', 2)")).toEqual([{ total: 4 }, { total: 4 }]);
  });

  it("finds only the agent's own records, and nothing without a sign-in", async () => {
    expect(await search("ka01ab1234", asB)).toEqual(["Bob"]);
    expect(await search("asha", asB)).toEqual([]);
    await expect(search("asha", publicKey)).rejects.toThrow("permission denied");
  });

  it("follows changes, and accepts texts of any length", async () => {
    await asA("update clients set name = repeat('😀', 5000) || 'x', email = repeat('y', 9000) where name = 'Ashalata'");
    expect(await search("ashalata")).toEqual([]);
    await asA("update clients set name = 'Ashalata', email = null where email is not null and length(email) = 9000");
    expect(await search("ashalata")).toEqual(["Ashalata"]);
    expect(await search("x".repeat(20_000))).toEqual([]);
  });

  it("answers within 200 ms for 2,000 clients among 20,000, by the index", async () => {
    await db.exec("alter table clients disable trigger user; alter table policies disable trigger user");
    const { rows: [{ id: a }] } = await db.query<{ id: string }>("select owner_id as id from clients where name = 'Asha'");
    // In portions with a pause: one long step would keep the test runner waiting for an answer until it gives up.
    for (let first = 1; first <= 18_000; first += 2000) {
      await db.query(`
        with owners as (select $1::uuid as id, 2000 as n union all select id, 18000 from auth.users where id <> $1),
        c as (
          insert into clients (owner_id, name, phone, email)
          select o.id, 'Client ' || md5(i::text), (9100000000 + i)::text, 'c' || i || '@example.in' from owners o, generate_series($2::int, least(o.n, $3::int)) i returning id, owner_id
        )
        insert into policies (owner_id, client_id, insurance_type_id, policy_number, vehicle_number)
        select c.owner_id, c.id, t.id, 'N' || md5(c.id::text), 'MH12' || left(md5(c.id::text || 'v'), 6)
        from c join insurance_types t on t.owner_id = c.owner_id, generate_series(1, 2)`, [a, first, first + 1999]);
      await new Promise((resume) => setImmediate(resume));
    }
    expect((await db.query<{ n: number }>("select count(*)::int as n from clients where name like 'Client %'")).rows[0].n).toBe(20_000);
    await db.exec("alter table clients enable trigger user; alter table policies enable trigger user");
    for (const table of ["clients", "policies"]) await db.exec(`vacuum analyze ${table}`);

    for (const query of ["9100001999", "client", "mh12ab", "asha 1234", "nobody at all"]) {
      const times: number[] = [];
      for (let i = 0; i < 5; i++) {
        const start = performance.now();
        await asA("select * from search_clients($1)", [query]);
        times.push(performance.now() - start);
      }
      // Other work on the computer can only make a run slower, so the fastest one tells how long the search takes.
      expect(Math.min(...times), query).toBeLessThan(200);
    }
    const plan = JSON.stringify(await asA("explain select id from clients c where owner_id = auth.uid() and strpos(search_text, 'x') > 0"));
    // Two indexes begin with the owner and cost about the same. Either way only the agent's own clients are read.
    expect(plan).toMatch(/Index (Only )?Scan using idx_clients_(search|owner) .*Index Cond: \(owner_id = /);
    expect(plan).not.toContain("Seq Scan");
  }, 180_000);
});
