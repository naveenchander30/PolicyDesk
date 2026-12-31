// @vitest-environment node

// From the file to the database and back: the routes, the rules, and the real access rules.

import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportPreview } from "@/features/transfer/import.server";
import { readTables } from "@/lib/tables/read-table";
import type { WrittenCell } from "@/lib/tables/table";
import { writeXlsx } from "@/lib/tables/xlsx";
import { APP, ask, startChatApp } from "@/test/chat-app";
import { GET as exportRoute } from "../export/route";
import { DELETE as undoRoute } from "./[id]/route";
import { POST as previewRoute } from "./preview/route";
import { GET as listRoute, POST as importRoute } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => app.session }));
const app = await startChatApp();
afterAll(() => app.db.close());

const FLAT = [
  "My clients;;;;;;", "Name;Mobile;Type;Policy No;Premium;Mode;Next due", "Asha;98765 43210;Motor;M-1;Rs. 12,000/-;Yearly;15/01/2027",
  "Bela;9123456789;Life;L-1;1,50,000;HLY;31/03/2027", "=cmd|' /C calc'!A0;+91 90000 00001;Life;L-2;500;Mly;05/02/2027"
].join("\n");

async function send(route: (request: Request) => Promise<Response>, file: string | Uint8Array<ArrayBuffer>, options: object = {}) {
  const form = new FormData();
  form.set("file", new File([file], "book.csv"));
  form.set("options", JSON.stringify(options));
  const body = await new Response(form).blob();
  return route(new Request(APP, { method: "POST", headers: { Origin: APP, "Content-Type": body.type, "Content-Length": String(body.size) }, body }));
}
const look = async (file: string | Uint8Array<ArrayBuffer> = FLAT, options = {}): Promise<ImportPreview> => (await send(previewRoute, file, options)).json();
const confirm = (fingerprint: string, file: string | Uint8Array<ArrayBuffer> = FLAT, options = {}, id: string = randomUUID()) =>
  send(importRoute, file, { ...options, id, fingerprint });
const undo = (id: string, body: object = {}) => undoRoute(ask("DELETE", body), { params: Promise.resolve({ id }) });
const count = async (table: string) => (await app.asA(`select count(*)::int as n from ${table}`))[0].n;
const download = async (query: string) => {
  const response = await exportRoute(new Request(`${APP}/api/export?${query}`));
  return { response, bytes: new Uint8Array(await response.clone().arrayBuffer()) };
};

beforeEach(async () => { await app.reset(); });

describe("importing", () => {
  it("shows everything first, writes on confirmation, and finds it all again the second time", async () => {
    const preview = await look();
    expect(preview.sheets[0]).toMatchObject({ kind: "policies", headingRow: 2, unsure: [], missing: [], ignored: [], rowCount: 3 });
    expect(preview.adds).toEqual({ insurers: [], insurance_types: ["Motor", "Life"], clients: 2, policies: 3, payments: 0 });
    expect(preview.isReady).toBe(true);
    expect(await count("policies")).toBe(0);

    const id = randomUUID();
    const answers = [await confirm(preview.fingerprint, FLAT, {}, id), await confirm(preview.fingerprint, FLAT, {}, id)];
    for (const answer of answers) {
      expect(answer.status).toBe(200);
      expect(await answer.json()).toEqual({ added: { insurers: 0, insurance_types: 2, clients: 2, policies: 3, payments: 0 } });
    }
    expect(await app.asA("select premium_amount::float, frequency, due_date::text from policies where policy_number = 'L-1'")).toEqual([
      { premium_amount: 150000, frequency: "half_yearly", due_date: "2027-03-31" }
    ]);

    const again = await look();
    expect(again.counts.policies).toMatchObject({ new: 0, exists: 3 });
    expect(again.isReady).toBe(false);

    const { imports } = await (await listRoute(new Request(APP))).json();
    // The step after an import can also be done later, for as long as there are policies without payments.
    expect(imports).toMatchObject([{ id, file_name: "book.csv", undone_at: null, withoutPayments: 3 }]);
    expect((await undo(id)).status).toBe(204);
    expect([await count("clients"), await count("policies"), await count("insurance_types")]).toEqual([1, 0, 0]);
  });

  it("writes nothing without the preview, after a change, or with an open problem", async () => {
    const { fingerprint } = await look();
    expect((await confirm("")).status).toBe(409);
    await app.asA("insert into clients (name, phone) values ('Bela', '9123456789')");
    const late = await confirm(fingerprint);
    expect(late.status).toBe(409);
    const { preview } = await late.json();
    expect(preview.adds.clients).toBe(1);
    expect(await count("policies")).toBe(0);

    const bad = FLAT.replace("15/01/2027", "32/01/2027");
    const withProblem = await look(bad);
    expect(withProblem.isReady).toBe(false);
    expect((await confirm(withProblem.fingerprint, bad)).status).toBe(409);
    const leaveOut = { leaveOut: ["0:3"] };
    const without = await look(bad, leaveOut);
    expect(without.isReady).toBe(true);
    expect((await confirm(without.fingerprint, bad, leaveOut)).status).toBe(200);
    expect(await count("policies")).toBe(2);
  });

  it("notices a record that is added between its own look and the writing", async () => {
    const { fingerprint } = await look();
    let isDone = false;
    app.database = (request) => {
      if (request.url.includes("rpc/run_import") && !isDone) {
        isDone = true;
        return Response.json(null);
      }
    };
    expect((await confirm(fingerprint)).status).toBe(409);
    expect(await count("policies")).toBe(0);
  });

  it("asks before it takes back later work", async () => {
    const id = randomUUID();
    await confirm((await look()).fingerprint, FLAT, {}, id);
    await app.asA("update clients set notes = 'Moved' where name = 'Bela'");
    const answer = await undo(id);
    expect(answer.status).toBe(409);
    const { lost } = await answer.json();
    expect(lost.changed_clients).toBe(1);
    expect(await count("policies")).toBe(3);
    expect((await undo(id, { accept: lost })).status).toBe(204);
    expect(await count("policies")).toBe(0);
  });

  it("does not say that an import is there when it was taken back since", async () => {
    const id = randomUUID();
    const { fingerprint } = await look();
    await confirm(fingerprint, FLAT, {}, id);
    await undo(id);
    // The preview is true again, so only the id tells that this is an old request.
    const answer = await confirm(fingerprint, FLAT, {}, id);
    expect(answer.status).toBe(409);
    expect((await answer.json()).preview).toMatchObject({ isReady: true, adds: { policies: 3 } });
    expect(await count("policies")).toBe(0);
    expect((await confirm(fingerprint)).status).toBe(200);
  });

  it("lets the agent say what the columns are", async () => {
    const file = "a,b,c\nChitra,9000000005,hello\n";
    expect((await look(file)).sheets[0]).toMatchObject({ kind: null });
    const sheets = [{ kind: "clients", headingRow: 1, columns: { clientName: 0, phone: 1, notes: 2 } }];
    const preview = await look(file, { sheets });
    expect(preview.rows[0].values).toEqual({ clientName: "Chitra", phone: "9000000005", notes: "hello" });
    expect(preview.isReady).toBe(true);
    expect((await look(file, { sheets: [{ kind: "clients", columns: { clientName: 0 } }] })).sheets[0].missing).toEqual(["phone"]);
  });

  it("asks whether Excel swapped day and month, and takes the answer", async () => {
    const rows = (day: WrittenCell) => [["Chitra", "9000000005", "Life", day], ["Dev", "9000000006", "Life", "25/12/2026"]];
    const file = writeXlsx([{ name: "x", headings: ["Client", "Phone", "Type", "Due date"], rows: rows({ day: "2026-03-04" }) }]);
    const open = await look(file);
    expect([open.isReady, open.sheets[0].excelDates]).toEqual([false, null]);
    // What the preview said can go back as it is.
    expect((await look(file, { sheets: [{ excelDates: null }] })).isReady).toBe(false);
    const swapped = await look(file, { sheets: [{ excelDates: "swapped" }] });
    expect([swapped.isReady, swapped.rows[0].values.dueDate]).toEqual([true, "3 Apr 2026"]);
    expect((await send(previewRoute, file, { sheets: [{ excelDates: "maybe" }] })).status).toBe(400);
  });

  it("answers a file made to keep it busy at once", async () => {
    const start = performance.now();
    await look(`${"(".repeat(30_000)},Client,Phone,Type\na,b,1,d\n`);
    expect((await send(previewRoute, `Name,Phone\n${"(".repeat(40_000)},1\n`)).status).toBe(422);
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it("refuses what is not a file it can read, before and after reading", async () => {
    expect((await send(previewRoute, "%PDF-1.7")).status).toBe(422);
    expect((await send(previewRoute, "")).status).toBe(400);
    expect((await send(previewRoute, FLAT, { sheets: [{ columns: { owner_id: 0 } }] })).status).toBe(400);
    expect((await send(previewRoute, "x".repeat(4 * 1024 * 1024 + 1))).status).toBe(413);
    const unstated = new Request(APP, { method: "POST", headers: { Origin: APP }, body: "x" });
    expect((await previewRoute(unstated)).status).toBe(411);
    const foreign = new Request(APP, { method: "POST", headers: { Origin: "http://evil.test" }, body: "x" });
    expect((await importRoute(foreign)).status).toBe(403);
    app.signIn(null);
    expect((await send(importRoute, FLAT)).status).toBe(401);
  });

  it("says that nothing was imported when the database fails", async () => {
    const { fingerprint } = await look();
    app.database = (request) => (request.url.includes("rpc/run_import") ? Response.json({ message: "timeout" }, { status: 500 }) : undefined);
    const answer = await confirm(fingerprint);
    expect(answer.status).toBe(502);
    expect((await answer.json()).error).toContain("Nothing was imported");
  });
});

describe("a file like an earlier one", () => {
  const OWN = "Register 2026\nWho,Reach,What for,Ref,Extra\nAsha,9876543210,Motor,M-1,x\n";
  const NEXT = OWN.replace("Asha,9876543210,Motor,M-1", "Dev,9000000006,Life,L-9");
  const sheets = [{ kind: "policies", headingRow: 2, columns: { clientName: 0, phone: 1, insuranceType: 2, policyNumber: 3 }, monthFirst: true }];
  const learn = async (file = OWN, options: object = { sheets }, id: string = randomUUID()) => {
    const { fingerprint } = await look(file, options);
    expect((await confirm(fingerprint, file, options, id)).status).toBe(200);
    return id;
  };

  it("is read the same way without a question, and can be added like that", async () => {
    expect((await look(NEXT)).sheets[0]).toMatchObject({ kind: null, readLike: null });
    await learn();
    const preview = await look(NEXT);
    expect(preview.sheets[0]).toMatchObject({ ...sheets[0], readLike: "book.csv", unsure: [], missing: [], ignored: ["Extra"] });
    expect(preview.rows[0].values).toMatchObject({ clientName: "Dev", policyNumber: "L-9" });
    // What the page sends back after the first look, for example to leave out a row, changes nothing.
    const { kind, headingRow, monthFirst } = preview.sheets[0];
    const again = await look(NEXT, { sheets: [{ kind, headingRow, monthFirst }] });
    expect(again.fingerprint).toBe(preview.fingerprint);
    expect((await confirm(preview.fingerprint, NEXT)).status).toBe(200);
  });

  it("may have its columns in another order, but not other columns", async () => {
    await learn();
    const moved = "Ref,Who,Extra,Reach,What for\nL-9,Dev,x,9000000006,Life\n";
    expect((await look(moved)).sheets[0]).toMatchObject({ kind: "policies", columns: { clientName: 1, phone: 3, insuranceType: 4, policyNumber: 0 } });
    expect((await look(NEXT.replace("Extra", "Something"))).sheets[0]).toMatchObject({ kind: null, readLike: null });
    expect((await look(NEXT.replace("Extra", "Extra,More"))).sheets[0]).toMatchObject({ kind: null, readLike: null });
  });

  it("tells columns with the same heading apart only by their place", async () => {
    await learn("Who,Reach,Date,Date,What for\nAsha,9876543210,01/02/2026,05/01/2027,Motor\n",
      { sheets: [{ kind: "policies", columns: { clientName: 0, phone: 1, dueDate: 3, insuranceType: 4 } }] });
    expect((await look("Who,Reach,Date,Date,What for\nDev,9000000006,01/02/2026,06/01/2027,Life\n")).sheets[0].columns.dueDate).toBe(3);
    expect((await look("Date,Who,Reach,Date,What for\n01/02/2026,Dev,9000000006,06/01/2027,Life\n")).sheets[0].readLike).toBeNull();
  });

  it("follows what the agent chooses for it, and then the latest file", async () => {
    await learn();
    const other = [{ kind: "clients", headingRow: 2, columns: { clientName: 0, phone: 1, notes: 4 } }];
    expect((await look(NEXT, { sheets: [{ kind: "clients" }] })).sheets[0]).toMatchObject({ kind: "clients", readLike: null });
    expect((await look(NEXT, { sheets: other })).sheets[0]).toMatchObject({ columns: { notes: 4 }, readLike: null });
    await learn(NEXT, { sheets: other });
    expect((await look(OWN)).sheets[0]).toMatchObject({ kind: "clients", columns: { clientName: 0, phone: 1, notes: 4 } });
  });

  it("says nothing of an earlier file when it is read the same way without it", async () => {
    await confirm((await look()).fingerprint);
    expect((await look()).sheets[0]).toMatchObject({ kind: "policies", readLike: null });
  });

  it("does not follow an import that was taken back, or another agent's", async () => {
    const id = await learn();
    app.signIn("b");
    expect((await look(NEXT)).sheets[0]).toMatchObject({ kind: null, readLike: null });
    app.signIn("a");
    expect((await look(NEXT)).sheets[0].readLike).toBe("book.csv");
    await undo(id);
    expect((await look(NEXT)).sheets[0]).toMatchObject({ kind: null, readLike: null });
  });

  it("is asked about again when the database keeps nothing, and the import still works", async () => {
    app.database = (request) => {
      if (request.url.includes("layouts") || request.method === "PATCH") return Response.json({ code: "42703", message: "column imports.layouts does not exist" }, { status: 400 });
    };
    await learn();
    expect(await count("policies")).toBe(1);
    expect((await look(NEXT)).sheets[0]).toMatchObject({ kind: null });
  });
});

describe("exporting", () => {
  async function fill() {
    await confirm((await look()).fingerprint);
    await app.asA("update clients set notes = E'Line 1\\nLine 2', email = '-1@x.in' where name = 'Bela'");
    await app.asA("insert into insurers (name) values ('Acme')");
    await app.asA(`update policies set insurer_id = (select id from insurers), vehicle_number = 'KA 01 AB 1234', starts_on = '2026-01-15',
      expires_on = '2027-12-31', last_premium_on = '2027-01-15' where policy_number = 'M-1'`);
    await app.asA(`insert into payments (policy_id, amount_due, amount_paid, due_date, paid_on, status)
      select id, 1200.50, 1200, date '2026-12-01', date '2026-12-05', 'paid' from policies where policy_number = 'M-1' union all
      select id, 500, 100, date '2027-01-05', null, 'pending' from policies where policy_number = 'L-2'`);
  }
  const everything = () => app.asA(`
    select k.name, k.phone, k.email, k.notes, t.name as type, p.policy_number, p.premium_amount, p.frequency, p.due_date::text, p.status,
      p.vehicle_number, p.starts_on::text, p.expires_on::text, p.last_premium_on::text, i.name as insurer,
      a.amount_due, a.amount_paid, a.due_date::text as due, a.paid_on::text, a.status as paid
    from clients k left join policies p on p.client_id = k.id left join insurance_types t on t.id = p.insurance_type_id
    left join insurers i on i.id = p.insurer_id
    left join payments a on a.policy_id = p.id order by k.name, p.policy_number`);

  it("gives a workbook that brings everything back into an empty PolicyDesk", async () => {
    await fill();
    const before = await everything();
    const { bytes, response } = await download("format=xlsx");
    expect(response.headers.get("Content-Disposition")).toMatch(/policydesk-\d{4}-\d\d-\d\d\.xlsx/);
    expect((await look(bytes)).counts).toMatchObject({ clients: { exists: 3 }, policies: { exists: 3 }, payments: { exists: 2 } });

    await app.asA("delete from clients");
    await app.asA("delete from insurance_types");
    await app.asA("delete from insurers");
    const preview = await look(bytes);
    expect(preview.rows.filter(({ problems }) => problems.length)).toEqual([]);
    expect((await confirm(preview.fingerprint, bytes)).status).toBe(200);
    expect(await everything()).toEqual(before);
  });

  it("gives CSV files that nothing in them can run, and that read back", async () => {
    await fill();
    for (const kind of ["clients", "policies", "payments"]) {
      const { bytes } = await download(`format=csv&table=${kind}`);
      const text = new TextDecoder().decode(bytes);
      expect(text).not.toMatch(/(^|,|\n)"?[=+@-]/);
      const preview = await look(bytes);
      expect(preview.sheets[0].kind).toBe(kind);
      expect(preview.counts[kind as "clients"]).toMatchObject({ new: 0, problem: 0 });
    }
  });

  it("exports one client with everything that belongs to them, and nobody else's", async () => {
    await fill();
    const [{ id }] = await app.asA("select id from clients where name = 'Asha'");
    const { bytes, response } = await download(`client=${id}`);
    expect(response.headers.get("Content-Disposition")).toContain("policydesk-Asha-");
    expect(readTables(bytes).map(({ rows }) => rows.length)).toEqual([2, 2, 2]);
    app.signIn("b");
    expect((await download(`client=${id}`)).response.status).toBe(404);
    expect(readTables((await download("format=xlsx")).bytes).map(({ rows }) => rows.length)).toEqual([1, 1, 1]);
    app.signIn(null);
    expect((await download("format=xlsx")).response.status).toBe(401);
  });

  it("gives an error and no half file when something cannot be read", async () => {
    app.database = (request) => (request.url.includes("/payments") ? Response.json({ message: "down" }, { status: 400 }) : undefined);
    expect((await download("format=xlsx")).response.status).toBe(502);
    expect((await download("format=csv")).response.status).toBe(400);
  });
});
