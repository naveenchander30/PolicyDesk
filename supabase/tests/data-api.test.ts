import { afterAll, beforeAll, expect, it } from "vitest";
import { createDataApi } from "./data-api";
import { MIGRATIONS, startPostgres } from "./project";

let project: Awaited<ReturnType<typeof startPostgres>>;

beforeAll(async () => {
  project = await startPostgres();
  await project.createProject({ open: false });
  await project.addStorage();
  for (const sql of MIGRATIONS.slice(1)) await project.runInSqlEditor(sql);
}, 60_000);

afterAll(() => project.db.close());

// The phone app marks a payment as paid like this.
it("changes a record and answers with the ones that are linked to it", async () => {
  const id = await project.createAccount("agent@example.test");
  const { handle } = createDataApi(project);
  const ask = async (method: string, path: string, body?: object) => {
    const request = new Request(`http://stand-in/rest/v1/${path}`, {
      method,
      headers: { Prefer: "return=representation" },
      body: body && JSON.stringify(body)
    });
    return (await handle(request, { role: "authenticated", id })).json();
  };

  const [client] = await ask("POST", "clients", { name: "Asha Rao", phone: "+91 00000 00001" });
  const [type] = await ask("POST", "insurance_types", { name: "Motor" });
  await ask("POST", "policies", { client_id: client.id, insurance_type_id: type.id, policy_number: "M-1" });

  expect(await ask("PATCH", "policies?policy_number=eq.M-1&select=policy_number,clients(name)", { policy_number: "M-2" })).toEqual([
    { policy_number: "M-2", clients: { name: "Asha Rao" } }
  ]);
}, 30_000);
