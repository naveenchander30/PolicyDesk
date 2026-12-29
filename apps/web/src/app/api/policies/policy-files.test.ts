// @vitest-environment node

// Policy documents, families and due lists, with the real database and its access rules.

import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dueMessage, groupDue } from "@policydesk/shared/due-list";
import { TEXTS } from "@policydesk/shared/texts";
import { chooseContact, fetchFamilies, moveToFamily, startFamily } from "@/features/clients/families";
import { fetchDueList } from "@/features/payments/due-list";
import { fetchPolicyFiles, LARGEST_POLICY_FILE, problemOfFile, sweepFiles, uploadPolicyFile } from "@/features/policies/policy-files";
import { ask, startChatApp } from "@/test/chat-app";
import { DELETE as deleteClientRoute, GET as contentsRoute } from "../clients/[id]/route";
import { DELETE, GET, POST } from "./files/[id]/route";

vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => app.session }));
const app = await startChatApp();
afterAll(() => app.db.close());

const of = (id: string) => ({ params: Promise.resolve({ id }) });
const pdf = (content = "%PDF-1.7 test", name = "My policy.pdf") => new File([content], name, { type: "application/pdf" });
let asha: string;
let policy: string;

beforeEach(async () => {
  asha = await app.reset();
  const [type] = await app.asA("insert into insurance_types (name) values ('Motor') returning id");
  [{ id: policy }] = (await app.asA("insert into policies (client_id, insurance_type_id, policy_number) values ($1, $2, 'M-1') returning id", [asha, type.id])) as { id: string }[];
});

async function upload(file = pdf()) {
  const id = randomUUID();
  await uploadPolicyFile(app.session, app.agentA, id, policy, file);
  return id;
}

describe("policy documents", () => {
  it("are listed once they are checked, and open for a minute", async () => {
    const id = await upload(pdf(undefined, `a\n${"x".repeat(300)}`));
    expect(await fetchPolicyFiles(app.session, policy)).toEqual([]);
    expect((await GET(ask("GET"), of(id))).status).toBe(404);

    expect(await (await POST(ask("POST"), of(id))).json()).toEqual({ size: 13 });
    const [file] = await fetchPolicyFiles(app.session, policy);
    expect(file).toMatchObject({ id, size: 13 });
    expect(file.file_name).toHaveLength(200);
    const opened = await GET(ask("GET"), of(id));
    expect(opened.status).toBe(302);
    expect(opened.headers.get("Location")).toMatch(new RegExp(`/object/sign/policy-files/${app.agentA}/${id}\\?token=.*download=`));
  });

  it("refuse anything but a PDF, before the upload and after it", async () => {
    await expect(upload(pdf("<html>"))).rejects.toThrow(TEXTS.file.wrongType);
    await expect(upload(pdf(""))).rejects.toThrow(TEXTS.file.empty);
    expect(problemOfFile(new Uint8Array(LARGEST_POLICY_FILE + 1))).toBe(TEXTS.file.tooLarge);
    expect(app.data.files.size).toBe(0);

    // Somebody who goes around the check in the browser.
    const id = await upload();
    app.data.files.get(`policy-files/${app.agentA}/${id}`)!.bytes = new TextEncoder().encode("<script>");
    const answer = await POST(ask("POST"), of(id));
    expect([answer.status, (await answer.json()).error]).toEqual([422, TEXTS.file.wrongType]);
    expect(app.data.files.size).toBe(0);
    expect(await app.asA("select id from policy_files")).toEqual([]);
  });

  it("belong to one agent", async () => {
    const id = await upload();
    await POST(ask("POST"), of(id));
    app.signIn("b");
    for (const answer of [await GET(ask("GET"), of(id)), await POST(ask("POST"), of(id)), await DELETE(ask("DELETE"), of(id))]) expect(answer.status).toBe(404);
    await expect(uploadPolicyFile(app.session, app.agentB, randomUUID(), policy, pdf())).rejects.toMatchObject({ code: "23503" });
    expect(app.data.files.size).toBe(1);
  });

  it("go away with the client, later if the folder does not answer now", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await upload();
    await POST(ask("POST"), of(id));
    const seen = await (await contentsRoute(ask("GET"), of(asha))).json();
    expect(seen.files).toBe(1);
    app.database = (request) => (request.url.includes("/storage/") ? Response.json({ message: "down" }, { status: 500 }) : undefined);
    expect((await deleteClientRoute(ask("DELETE", { seen }), of(asha))).status).toBe(204);
    expect(app.data.files.size).toBe(1);
    app.database = null;
    await sweepFiles(app.session, app.agentA);
    expect(app.data.files.size).toBe(0);
    expect(await app.asA("select id from removed_files")).toEqual([]);
  });

  it("does not keep a file whose client is deleted while it is on the way", async () => {
    let gone: Promise<unknown> | undefined;
    app.database = (request) => {
      if (request.url.includes("/storage/v1/object/policy-files")) gone ??= app.asA("delete from clients");
      return undefined;
    };
    await expect(upload()).rejects.toThrow(TEXTS.file.policyGone);
    await gone;
    expect(await app.asA("select id from policies")).toEqual([]);
    expect(app.data.files.size).toBe(0);
  });

  it("does not keep a file that arrived after its row was deleted", async () => {
    const id = await upload();
    await app.asA("delete from policies");
    expect((await POST(ask("POST"), of(id))).status).toBe(404);
    expect(app.data.files.size).toBe(0);
  });

  it("finds files that nothing knows of, and leaves all others", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const kept = await upload();
    const file = { bytes: new TextEncoder().encode("%PDF-"), type: "application/pdf" };
    const strays = Array.from({ length: 1100 }, () => `policy-files/${app.agentA}/${randomUUID()}`);
    const others = `policy-files/${app.agentB}/${randomUUID()}`;
    for (const path of [...strays, others]) app.data.files.set(path, file);

    // Without knowing which rows there are, nothing is deleted.
    app.database = (request) => (/policy_files\?select=id&id=in/.test(request.url) ? Response.json({ message: "down" }, { status: 400 }) : undefined);
    await sweepFiles(app.session, app.agentA);
    expect(app.data.files.size).toBe(1102);
    app.database = null;
    await sweepFiles(app.session, app.agentA);
    expect([...app.data.files.keys()].sort()).toEqual([`policy-files/${app.agentA}/${kept}`, others].sort());
  });

  it("does not keep uploads that never finished", async () => {
    await upload();
    await sweepFiles(app.session, app.agentA);
    expect(app.data.files.size).toBe(1);
    await app.asA("update policy_files set created_at = now() - interval '25 hours'");
    await sweepFiles(app.session, app.agentA);
    expect(app.data.files.size).toBe(0);
  });
});

describe("families and due lists", () => {
  it("puts what a family owes into one message for its contact", async () => {
    const [{ id: bela }] = (await app.asA("insert into clients (name, phone) values ('Bela', '2') returning id")) as { id: string }[];
    const id = randomUUID();
    await startFamily(app.session, id, "Rao", bela);
    await startFamily(app.session, id, "Rao", bela);
    await moveToFamily(app.session, asha, id, null);
    expect(await fetchFamilies(app.session)).toMatchObject([{ id, name: "Rao", contact_client_id: bela, members: [{ name: "Asha" }, { name: "Bela" }] }]);

    await app.asA("insert into payments (policy_id, amount_due, due_date) values ($1, 100, '2026-12-30'), ($1, 5, '2026-01-01')", [policy]);
    const range = { from: "2026-12-28", until: "2027-01-03" };
    expect(await fetchDueList(app.session, range, true)).toHaveLength(2);
    const [group] = groupDue(await fetchDueList(app.session, range));
    expect(group).toMatchObject({ name: "Bela", phone: "2", familyName: "Rao", total: 100 });
    expect(dueMessage(group)).toContain("- Asha, Motor M-1: ₹100");

    await moveToFamily(app.session, bela, null, id);
    await expect(chooseContact(app.session, id, bela, null)).rejects.toMatchObject({ code: "23514" });
    expect(groupDue(await fetchDueList(app.session, range))[0]).toMatchObject({ name: "Asha", familyName: null });
    app.database = () => Response.json({ message: "down" }, { status: 400 });
    await expect(fetchDueList(app.session, range)).rejects.toMatchObject({ message: "down" });
  });
});
