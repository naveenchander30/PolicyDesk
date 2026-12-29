import { describe, expect, it } from "vitest";
import { asSeen, ChangedMeanwhile, POLICY_RULES, RecordSaver, type RecordStore, type SavedPolicy } from "./safe-save";

const opened: SavedPolicy = {
  client_id: "c1", insurance_type_id: "t1", policy_number: "P-1", premium_amount: 1000, frequency: "monthly", due_date: "2027-01-05",
  status: "active", starts_on: null, expires_on: null, grace_days: null, auto_instalments: true
};

/** A database with one policy. `loses` lets a change through and then drops the answer. */
type Database = {
  row: SavedPolicy | null; loses: boolean; refuses: boolean; onWrite: () => void;
  writes: { changes: Partial<SavedPolicy>; expected: Partial<SavedPolicy> }[]; store: RecordStore<SavedPolicy>;
};
function database(row: SavedPolicy | null = { ...opened }): Database {
  const db: Database = {
    row, loses: false, refuses: false, onWrite: () => {},
    writes: [],
    store: {
      async write(changes, expected) {
        db.writes.push({ changes, expected });
        if (db.refuses) throw { code: "23514", message: "check" };
        const now = db.row as Record<string, unknown> | null;
        const fits = now !== null && Object.entries(expected).every(([field, value]) => (now[field] ?? null) === value);
        if (fits) Object.assign(now, changes);
        if (fits) db.onWrite();
        if (db.loses) throw new TypeError("Failed to fetch");
        return fits;
      },
      read: async () => db.row && { ...db.row }
    }
  };
  return db;
}
const form = () => new RecordSaver(opened, POLICY_RULES);
const failure = (work: Promise<void>) => work.then(() => null, (error) => error as ChangedMeanwhile<SavedPolicy>);

describe("RecordSaver", () => {
  it("sends only what was changed, and only while nothing important is different", async () => {
    const db = database();
    await form().save(db.store, { ...opened, policy_number: "P-2" });
    expect(db.writes).toHaveLength(1);
    expect(db.writes[0].changes).toEqual({ policy_number: "P-2" });
    expect(db.writes[0].expected).toEqual({
      policy_number: "P-1", premium_amount: 1000, frequency: "monthly", due_date: "2027-01-05", status: "active", starts_on: null, expires_on: null,
      auto_instalments: true
    });
  });

  it("sends nothing when nothing was changed", async () => {
    const db = database();
    await form().save(db.store, { ...opened, expires_on: null });
    expect(db.writes).toEqual([]);
  });

  it("lets changes to different fields stand side by side", async () => {
    const db = database({ ...opened, policy_number: "P-9" });
    await form().save(db.store, { ...opened, grace_days: 20 });
    expect(db.row).toMatchObject({ policy_number: "P-9", grace_days: 20 });
  });

  it("never saves over another premium, and says what it is now", async () => {
    const db = database({ ...opened, premium_amount: 1500, due_date: "2027-02-05" });
    const saver = form();
    const problem = await failure(saver.save(db.store, { ...opened, policy_number: "P-2" }));
    expect(problem).toBeInstanceOf(ChangedMeanwhile);
    expect(problem!.message).toBe(
      "This policy was changed in the meantime. Nothing was saved, and what you typed is still here. It says now: Premium: ₹1,500, Due date: 5 Feb 2027."
    );
    expect(problem!.fields).toEqual(["premium_amount", "due_date"]);
    expect(db.row).toMatchObject({ policy_number: "P-1", premium_amount: 1500 });

    // Pressing the button again changes nothing about that. Loading the changes does.
    expect(await failure(saver.save(db.store, { ...opened, policy_number: "P-2" }))).toBeInstanceOf(ChangedMeanwhile);
    saver.load(problem!);
    await saver.save(db.store, { ...opened, premium_amount: 1500, due_date: "2027-02-05", policy_number: "P-2" });
    expect(db.row).toMatchObject({ policy_number: "P-2", premium_amount: 1500, due_date: "2027-02-05" });
  });

  it("does not save over the same field, also when it is not an important one", async () => {
    const db = database({ ...opened, policy_number: "P-9" });
    const problem = await failure(form().save(db.store, { ...opened, policy_number: "P-2" }));
    expect(problem!.message).toContain("Policy number: P-9");
    expect(db.row!.policy_number).toBe("P-9");
  });

  it("repeats a save whose answer was lost without changing anything twice", async () => {
    const db = database();
    // Like the database, which moves the first day itself when the frequency changes.
    db.onWrite = () => Object.assign(db.row!, { due_date: "2027-03-05" });
    db.loses = true;
    const saver = form();
    const wanted = { ...opened, frequency: "quarterly" };
    expect((await failure(saver.save(db.store, wanted)))!.message).toBe("Failed to fetch");
    db.loses = false;
    await saver.save(db.store, wanted);
    expect(db.writes).toHaveLength(1);
    expect(db.row).toMatchObject({ frequency: "quarterly", due_date: "2027-03-05" });
  });

  it("takes back what a lost save had changed when the agent has changed it back", async () => {
    const db = database();
    db.loses = true;
    const saver = form();
    await failure(saver.save(db.store, { ...opened, policy_number: "P-2" }));
    db.loses = false;
    await saver.save(db.store, { ...opened, grace_days: 20 });
    expect(db.row).toMatchObject({ policy_number: "P-1", grace_days: 20 });
  });

  it("saves the rest when a part is there already", async () => {
    const db = database({ ...opened, policy_number: "P-2" });
    await form().save(db.store, { ...opened, policy_number: "P-2", grace_days: 20 });
    expect(db.row).toMatchObject({ policy_number: "P-2", grace_days: 20 });
  });

  it("knows after a refusal that nothing was saved", async () => {
    const db = database();
    db.refuses = true;
    const saver = form();
    await failure(saver.save(db.store, { ...opened, premium_amount: 5 }));
    db.refuses = false;
    db.row!.premium_amount = 5;
    // Somebody else entered the same premium, which is no contradiction.
    await saver.save(db.store, { ...opened, premium_amount: 5 });
    expect(db.row!.premium_amount).toBe(5);
  });

  it("says that the record is gone", async () => {
    const problem = await failure(form().save(database(null).store, { ...opened, premium_amount: 5 }));
    expect(problem!.message).toBe("This policy was deleted in the meantime. Nothing was saved.");
  });

  it("compares long texts itself, because an address cannot hold them", async () => {
    const long = "n".repeat(5000);
    const rules = { what: "client", fields: { notes: { label: "Notes", show: String } } };
    const row = { notes: long };
    const seen: object[] = [];
    const store: RecordStore<{ notes: string }> = {
      write: async (changes, expected) => { seen.push(expected); Object.assign(row, changes); return true; },
      read: async () => ({ ...row })
    };
    await new RecordSaver({ notes: long }, rules).save(store, { notes: "short" });
    expect(seen).toEqual([{}]);
    row.notes = "from the phone";
    await expect(new RecordSaver({ notes: long }, rules).save(store, { notes: "short" })).rejects.toThrow("Notes: from the phone");
  });
});

describe("asSeen", () => {
  it("asks for empty values in the way that finds them", () => {
    const asked: string[] = [];
    const query = {
      eq: (column: string, value: unknown) => (asked.push(`${column}=${value}`), query),
      is: (column: string) => (asked.push(`${column} is empty`), query)
    };
    asSeen(query, { a: 1, b: null, c: undefined, d: "x" });
    expect(asked).toEqual(["a=1", "b is empty", "c is empty", "d=x"]);
  });
});
