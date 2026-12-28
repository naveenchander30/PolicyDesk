// @vitest-environment node

// The real migration files in a real Postgres: families, due lists and policy documents.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startMessages } from "./message-project";
import type { Row, Run } from "./project";

const { db, publicKey, asA, asB, agentA, agentB, startOver } = await startMessages({ open: true });
afterAll(() => db.close());

let asha: string;
let bela: string;
let family: string;
let policy: string;

const one = async (run: Run, sql: string, params?: unknown[]) => (await run(sql, params))[0];
const id = async (run: Run, sql: string, params?: unknown[]) => (await one(run, sql, params)).id as string;

beforeEach(async () => {
  asha = await startOver();
  bela = await id(asA, "insert into clients (name, phone) values ('Bela', '2') returning id");
  family = await id(asA, "insert into families (name) values ('Rao') returning id");
  await asA("update clients set family_id = $1", [family]);
  const type = await id(asA, "insert into insurance_types (name) values ('Motor') returning id");
  policy = await id(asA, "insert into policies (client_id, insurance_type_id) values ($1, $2) returning id", [bela, type]);
});

describe("families", () => {
  const contact = async () => (await one(asA, "select contact_client_id as id from families"))?.id;
  const choose = (client: string, run = asA) => run("update families set contact_client_id = $1 returning id", [client]);

  it("has a member as contact, until they leave or are deleted", async () => {
    await choose(asha);
    expect(await contact()).toBe(asha);
    await asA("update clients set family_id = null where id = $1", [asha]);
    expect(await contact()).toBeNull();
    await expect(choose(asha)).rejects.toThrow("has to be a member");
    await choose(bela);
    await asA("update clients set family_id = $2 where id = $1", [asha, family]);
    await asA("delete from clients where id = $1", [bela]);
    expect(await contact()).toBeNull();
    // The last one takes the family along.
    await asA("update clients set family_id = null");
    expect(await asA("select id from families")).toEqual([]);
  });

  it("leaves the clients when the family is dissolved", async () => {
    await choose(asha);
    await asA("delete from families");
    expect(await asA("select name, family_id from clients order by name")).toEqual([{ name: "Asha", family_id: null }, { name: "Bela", family_id: null }]);
  });

  it("belongs to one agent", async () => {
    const bob = await id(asB, "insert into clients (name, phone) values ('Bob', '1') returning id");
    await expect(asB("update clients set family_id = $1", [family])).rejects.toThrow("foreign key");
    await expect(choose(bob)).rejects.toThrow("has to be a member");
    expect(await choose(bob, asB)).toEqual([]);
    expect(await asB("select * from families")).toEqual([]);
    await expect(publicKey("select * from families")).rejects.toThrow("permission denied");
  });
});

describe("due_list", () => {
  const list = async (overdue = false, run = asA) =>
    (await run("select due_date::text as day, owed::float, client_name, family_name, contact_id, contact_name from due_list('2026-12-28', '2027-01-03', $1)", [overdue]));

  it("lists what is not paid, with the family and its contact", async () => {
    await asA("update families set contact_client_id = $1", [asha]);
    await asA(`insert into payments (policy_id, amount_due, amount_paid, due_date, status, paid_on) values
      ($1, 100, 0, '2026-12-28', 'pending', null), ($1, 100, 30, '2027-01-03', 'pending', null), ($1, 100, 0, '2027-01-04', 'pending', null),
      ($1, 100, 0, '2026-12-27', 'pending', null), ($1, 100, 100, '2026-12-30', 'paid', '2026-12-30'), ($1, 100, 0, null, 'pending', null)`, [policy]);
    const who = { client_name: "Bela", family_name: "Rao", contact_id: asha, contact_name: "Asha" };
    expect(await list()).toEqual([{ day: "2026-12-28", owed: 100, ...who }, { day: "2027-01-03", owed: 70, ...who }]);
    expect((await list(true)).map(({ day }) => day)).toEqual(["2026-12-27", "2026-12-28", "2027-01-03"]);
    expect(await list(true, asB)).toEqual([]);
  });
});

describe("policy documents", () => {
  const add = (facts: Row = {}, run = asA) => {
    const row: Row = { policy_id: policy, file_name: "policy.pdf", size: 10, ...facts };
    return id(run, `insert into policy_files (${Object.keys(row)}) values (${Object.keys(row).map((_, i) => `$${i + 1}`)}) returning id`, Object.values(row));
  };

  it("are remembered for deletion, also when the whole client is deleted", async () => {
    const [first, second] = [await add(), await add()];
    await asA("delete from policy_files where id = $1", [first]);
    const contents = (await one(asA, "select client_contents($1) as c", [bela])).c as Row;
    expect(contents.files).toBe(1);
    expect((await one(asA, "select delete_client($1, $2) as c", [bela, { ...contents, files: 0 }])).c).toEqual(contents);
    expect((await one(asA, "select delete_client($1, $2) as c", [bela, contents])).c).toBeNull();
    expect(await asA("select id, owner_id from removed_files order by removed_at")).toEqual([{ id: first, owner_id: agentA }, { id: second, owner_id: agentA }]);
    expect(await asB("select id from removed_files")).toEqual([]);
  });

  it("belong to the agent of the policy", async () => {
    await expect(add({}, asB)).rejects.toThrow("foreign key");
    const file = await add();
    expect(await asB("delete from policy_files returning id")).toEqual([]);
    // Somebody else's note about the same file does not get in the way.
    await asB("insert into removed_files (id, owner_id) values ($1, $2)", [file, agentB]);
    await asA("delete from policy_files");
    expect(await asA("select id from removed_files")).toEqual([{ id: file }]);
    await expect(add({ file_name: " " })).rejects.toThrow("check");
    await expect(add({ size: 0 })).rejects.toThrow("check");
  });

  it("count as work that an undone import would lose", async () => {
    await add();
    expect(await one(asA, "select changed_at is not null as changed from policies")).toEqual({ changed: true });
  });

  it("lie in a private folder per agent, PDF only and up to 10 MB", async () => {
    const put = (run: Run, folder: string) => run("insert into storage.objects (bucket_id, name) values ('policy-files', $1)", [`${folder}/x`]);
    await put(asA, agentA);
    await expect(put(asA, agentB)).rejects.toThrow("row-level security");
    expect(await asB("select name from storage.objects where bucket_id = 'policy-files'")).toEqual([]);
    expect(await publicKey("select name from storage.objects")).toEqual([]);
    const { rows } = await db.query("select public, file_size_limit::int as size, allowed_mime_types as types from storage.buckets where id = 'policy-files'");
    expect(rows).toEqual([{ public: false, size: 10 * 1024 * 1024, types: ["application/pdf"] }]);
  });
});
