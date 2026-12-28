// @vitest-environment node

// The real migration files in a real Postgres: what kind of insurance a type is.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startMessages } from "./message-project";
import { MIGRATIONS } from "./project";

const { db, asA, asB, runInSqlEditor, startOver } = await startMessages({ open: true });
afterAll(() => db.close());
beforeEach(async () => { await startOver(); });

const category = async (name: string) =>
  (await asA("insert into insurance_types (name) values ($1) returning category", [name]))[0].category;

describe("the kind of an insurance type", () => {
  it.each([
    ["Life", "life"], [" term-life  Insurance", "life"], ["Health Insurance Policy", "health"], ["Mediclaim", "health"], ["Two Wheeler", "motor"],
    ["CAR", "motor"], ["Travel", "other"], ["मोटर", "motor"], ["Personal accident", null], ["Life and health", null], ["Insurance", null], ["Carpenter", null]
  ])("takes %j for %s", async (name, expected) => {
    expect(await category(name)).toBe(expected);
  });

  it("leaves the agent's choice alone, also when the migration runs again", async () => {
    await asA("insert into insurance_types (name, category) values ('Motor', 'other')");
    await asA("insert into insurance_types (name) values ('Savings')");
    await asA("update insurance_types set category = 'life' where name = 'Savings'");
    await runInSqlEditor(MIGRATIONS[7]);
    expect(await asA("select name, category from insurance_types order by name")).toEqual([
      { name: "Motor", category: "other" }, { name: "Savings", category: "life" }
    ]);
  });

  it("follows a new name, but not when the agent chose the kind", async () => {
    const rename = async (from: string, to: string, more = "") =>
      (await asA(`update insurance_types set name = $2${more} where name = $1 returning category`, [from, to]))[0].category;
    await asA("insert into insurance_types (name) values ('Car'), ('Gold')");
    expect(await rename("Car", "Mediclaim")).toBe("health");
    expect(await rename("Mediclaim", "Savings")).toBeNull();
    expect(await rename("Gold", "Term life")).toBe("life");
    expect(await rename("Term life", "Motor", ", category = 'other'")).toBe("other");
    expect(await rename("Motor", "Health")).toBe("other");
  });

  it("fills in the types that were there before", async () => {
    await asA("insert into insurance_types (name) values ('Motor'), ('Gold')");
    await db.exec("update insurance_types set category = null");
    await runInSqlEditor(MIGRATIONS[7]);
    expect(await asA("select category from insurance_types order by name")).toEqual([{ category: null }, { category: "motor" }]);
    expect(await asB("select * from insurance_types")).toEqual([]);
  });

  it("refuses other kinds and impossible days", async () => {
    await expect(asA("insert into insurance_types (name, category) values ('X', 'Motor')")).rejects.toThrow("category_check");
    const [{ id }] = await asA("insert into insurance_types (name) values ('Y') returning id");
    await expect(asA("insert into policies (client_id, insurance_type_id, grace_days) select id, $1, -1 from clients", [id])).rejects.toThrow("grace_days_check");
  });
});
