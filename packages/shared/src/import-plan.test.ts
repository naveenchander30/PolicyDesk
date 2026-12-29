import { describe, expect, it } from "vitest";
import { type Columns, findHeadingRow, guessKind, type ImportKind, matchColumns } from "./import-fields";
import { type Book, type ImportPlan, type ImportSheet, planImport } from "./import-plan";
import type { Cell } from "./import-values";

const emptyBook: Book = { clients: [], insuranceTypes: [], insurers: [], policies: [], payments: [] };
const book: Book = {
  clients: [
    { id: "c-asha", name: "Asha Rao", phone: "98765 43210", email: null },
    { id: "c-bela", name: "Bela Shah", phone: "+91 91234 56789", email: null }
  ],
  insuranceTypes: [{ id: "t-motor", name: "Motor" }],
  insurers: [{ id: "i-acme", name: "Acme General" }],
  policies: [
    { id: "p-1", client_id: "c-asha", insurance_type_id: "t-motor", policy_number: "KA/123-4", vehicle_number: null, insurer_id: null, signed_on: null, starts_on: null, last_premium_on: null, expires_on: null, premium_amount: 12000, frequency: "yearly", due_date: "2027-01-15" }
  ],
  payments: [{ id: "a-1", policy_id: "p-1", due_date: "2026-01-15", amount_due: 12000, status: "paid", amount_paid: 12000, paid_on: "2026-01-10" }]
};

function sheet(kind: ImportKind, table: Cell[][], more: Partial<ImportSheet> = {}): ImportSheet {
  const [headings, ...rows] = table;
  const { columns, unsure } = matchColumns(headings, kind);
  expect(unsure).toEqual([]);
  return { name: kind, kind, columns, monthFirst: false, rows: rows.map((cells, i) => ({ number: i + 2, cells })), ...more };
}
const today = "2026-12-28";
const plan = (sheets: ImportSheet[], known = book, leftOut: string[] = []) => planImport(sheets, known, { today, leftOut: new Set(leftOut) });
const states = ({ rows }: ImportPlan) => rows.map(({ status }) => status);
const texts = ({ rows }: ImportPlan, i = 0) => [...rows[i].problems.map(({ text }) => text), ...rows[i].notes].join(" | ");

describe("matchColumns", () => {
  const match = (headings: Cell[], kind: ImportKind = "policies") => matchColumns(headings, kind);

  it("knows the headings that agents use", () => {
    expect(match(["Sr No", "Party Name", "Mobile No.", "POLICY NO", "Type of Insurance", "Prem. Amt (Rs.)", "Mode", "DOC", "FUP"]).columns).toEqual({
      clientName: 1, phone: 2, policyNumber: 3, insuranceType: 4, premium: 5, frequency: 6, startsOn: 7, dueDate: 8
    });
    expect(match(["नाम", "मोबाइल नंबर", "प्रीमियम"]).columns).toEqual({ clientName: 0, phone: 1, premium: 2 });
  });
  it("knows short headings, and what such a sheet is about", () => {
    const headings = ["Sr.No.", "Party Name", "Mob. No.", "Type of Ins.", "Co. Name", "Policy No.", "Veh. No.", "Premium Amt", "Mode", "Due Dt.", "Expiry Dt", "Remarks"];
    expect(guessKind("Sheet1", headings)).toBe("policies");
    expect(match(headings)).toEqual({
      columns: { clientName: 1, phone: 2, insuranceType: 3, insurer: 4, policyNumber: 5, vehicleNumber: 6, premium: 7, frequency: 8, dueDate: 9, expiresOn: 10 },
      unsure: []
    });
    expect(match(["Dt. of Issue", "Start Dt."]).columns).toEqual({ signedOn: 0, startsOn: 1 });
  });
  it("leaves the choice to the agent when two columns fit", () => {
    expect(match(["Name", "Mobile", "Phone"], "clients")).toEqual({ columns: { clientName: 0 }, unsure: ["phone"] });
  });
  it("does not take a column of amounts for dates", () => {
    expect(match(["Name", "Type", "Premium Due"]).columns).toEqual({ clientName: 0, insuranceType: 1 });
  });
  it("is not kept busy by a cell full of brackets", () => {
    const start = performance.now();
    findHeadingRow([{ cells: ["(".repeat(30_000), "((".repeat(99), "Name", "Phone"] }]);
    match(["(".repeat(30_000), "Premium (Rs.) (yearly)"]);
    expect(performance.now() - start).toBeLessThan(200);
    expect(match(["Premium (Rs.) [yearly]"]).columns).toEqual({ premium: 0 });
  });
  it("finds the headings below a title, and what the sheet is about", () => {
    expect(findHeadingRow([{ cells: ["My clients 2026"] }, { cells: [] }, { cells: ["Name", "Mobile"] }, { cells: ["Asha", "1"] }])).toBe(2);
    expect(guessKind("Sheet1", ["Name", "Mobile"])).toBe("clients");
    expect(guessKind("Sheet1", ["Name", "Mobile", "Policy No", "Type", "Premium"])).toBe("policies");
    expect(guessKind("Payments", ["Policy No", "Due date", "Amount", "Paid on"])).toBe("payments");
    expect(guessKind("Sheet1", ["Colour", "Size"])).toBeNull();
  });
});

describe("insurers, vehicles and dates of a policy", () => {
  const policies = (...rows: Cell[][]) =>
    sheet("policies", [["Name", "Mobile", "Type", "Company", "Policy No", "Reg. No.", "Start date", "End date", "Last premium on"], ...rows]);

  it("uses an insurer that is there, and adds a new one once", () => {
    const result = plan([policies(
      ["Asha Rao", "9876543210", "Motor", "ACME general", "A-1", "ka 01 ab 1234", "01/04/2026", "31/03/2027", "01/01/2027"],
      ["Asha Rao", "9876543210", "Motor", "Bharat", "A-2"], ["Asha Rao", "9876543210", "Motor", "bharat ", "A-3"]
    )]);
    expect(states(result)).toEqual(["new", "new", "new"]);
    expect(result.records.insurers).toHaveLength(1);
    const [first, second, third] = result.records.policies;
    expect(first).toMatchObject({ insurer_id: "i-acme", vehicle_number: "ka 01 ab 1234", starts_on: "2026-04-01", expires_on: "2027-03-31", last_premium_on: "2027-01-01" });
    expect([second.insurer_id, third.insurer_id]).toEqual([result.records.insurers[0].ref, result.records.insurers[0].ref]);
    expect(texts(result, 1)).toContain('New insurer "Bharat".');
  });

  it("adds no insurer for a row that is not imported", () => {
    const result = plan([policies(["Asha Rao", "9876543210", "Motor", "Bharat", "A-2", null, "01/04/2027", "31/03/2027"])]);
    expect(states(result)).toEqual(["problem"]);
    expect(result.records.insurers).toEqual([]);
  });
});

describe("clients", () => {
  const clients = (...rows: Cell[][]) => sheet("clients", [["Name", "Mobile", "Email", "Notes"], ...rows]);

  it("adds new ones and recognises known ones, however name and number are written", () => {
    const result = plan([clients(["Chitra", 9988776655, "c@x.in", "Line 1\nLine 2"], ["Mrs. ASHA  RAO", "+91-98765-43210"])]);
    expect(states(result)).toEqual(["new", "exists"]);
    expect(result.records.clients).toEqual([
      { ref: "new:1", name: "Chitra", phone: "9988776655", email: "c@x.in", notes: "Line 1\nLine 2" }
    ]);
  });
  it("points out a shared number, an odd number and an odd email address, and saves them as written", () => {
    const result = plan([clients(["Arun Rao", "9876543210", "arun"], ["Dev", "98765 43210 / 98450 12345"])]);
    expect(states(result)).toEqual(["new", "new"]);
    expect(texts(result)).toMatch(/Asha Rao has the same phone number.*email/);
    expect(texts(result, 1)).toMatch(/WhatsApp cannot use/);
  });
  it("reports every problem of a row, and the same client twice in the file", () => {
    const result = plan([clients([null, null], ["Dev", "9000000001"], ["dev", "90000 00001"])]);
    expect(states(result)).toEqual(["problem", "new", "problem"]);
    expect(result.rows[0].problems.map(({ field }) => field)).toEqual(["clientName", "phone"]);
    expect(texts(result, 2)).toMatch(/row 3/);
    expect(result.records.clients).toHaveLength(1);
  });
  it("takes the second of two equal rows when the first is left out", () => {
    const result = plan([clients(["Dev", "9000000001"], ["dev", "90000 00001"])], book, ["0:2"]);
    expect(states(result)).toEqual(["left-out", "new"]);
  });
});

describe("policies", () => {
  const heading = ["Name", "Mobile", "Type", "Policy No", "Premium", "Mode", "Due date", "Start date", "Expiry"];
  const policies = (...rows: Cell[][]) => sheet("policies", [heading, ...rows]);

  it("adds clients, types and policies from one flat list, each once", () => {
    const result = plan([policies(
      ["Chitra", "9988776655", "Health", "H-1", "25,000", "YLY", "01/04/2027"],
      ["Chitra", "99887 76655", "health", "H-2", 5000, "Half yearly", { day: "2027-05-31" }],
      ["Bela Shah", "9123456789", "motor", "M-9", null, null, null]
    )]);
    expect(states(result)).toEqual(["new", "new", "new"]);
    const { clients, insurance_types, policies: added } = result.records;
    expect(clients.map(({ name }) => name)).toEqual(["Chitra"]);
    expect(insurance_types.map(({ name }) => name)).toEqual(["Health"]);
    expect(added.map(({ client_id }) => client_id)).toEqual([clients[0].ref, clients[0].ref, "c-bela"]);
    expect(added[1]).toMatchObject({ insurance_type_id: insurance_types[0].ref, premium_amount: 5000, frequency: "half_yearly", due_date: "2027-05-31", status: "active" });
    expect(added[2]).toMatchObject({ insurance_type_id: "t-motor", premium_amount: null });
  });
  it("recognises a policy by its number, and says what differs", () => {
    const result = plan([policies(["Asha Rao", "9876543210", "Motor", "ka 123 4", 13000, "yearly", "15/01/2027"])]);
    expect(states(result)).toEqual(["exists"]);
    expect(texts(result)).toMatch(/not changed\. Different there: Premium\./);
    expect(result.records.policies).toEqual([]);
  });
  it("stops at a number that belongs to somebody else, twice the same one, and an end before the start", () => {
    const result = plan([policies(
      ["Bela Shah", "9123456789", "Motor", "KA123-4"],
      ["Bela Shah", "9123456789", "Motor", "M-1"],
      ["Bela Shah", "9123456789", "Motor", "M 1"],
      ["Bela Shah", "9123456789", "Motor", "M-2", null, null, null, "01/01/2027", "01/01/2026"]
    )]);
    expect(states(result)).toEqual(["problem", "new", "problem", "problem"]);
    expect(texts(result)).toMatch(/belongs to Asha Rao/);
  });
  it("finds a client without a phone number only when there is exactly one", () => {
    const twins = { ...book, clients: [...book.clients, { id: "c-3", name: "Asha Rao", phone: "9000000009", email: null }] };
    const row = ["Asha Rao", null, "Motor", "M-1"];
    expect(texts(plan([policies(row)]))).toMatch(/Found by name only: Asha Rao, 98765 43210/);
    expect(texts(plan([policies(row)], twins))).toMatch(/several clients called Asha Rao/);
    expect(texts(plan([policies(["Nobody", null, "Motor", "M-1"])]))).toMatch(/no client called Nobody/);
  });
  it("lets a later row bring its client itself when an earlier one has a problem", () => {
    const result = plan([policies(["Dev", "9000000001", "Life", "L-1", "abc"], ["Dev", "9000000001", "Life", "L-2", 500])]);
    expect(states(result)).toEqual(["problem", "new"]);
    expect(result.records.clients).toHaveLength(1);
    expect(result.records.insurance_types).toHaveLength(1);
    expect(result.records.policies[0].client_id).toBe(result.records.clients[0].ref);
  });
  it("recognises a policy without a number by its details", () => {
    const row = ["Dev", "9000000001", "Life", null, 500, "monthly", "05/01/2027"];
    const first = plan([policies(row)]);
    expect(texts(first)).toMatch(/Without a policy number/);
    const saved: Book = {
      ...emptyBook,
      clients: [{ id: "c", name: "Dev", phone: "9000000001", email: null }],
      insuranceTypes: [{ id: "t", name: "Life" }],
      policies: [{ ...first.records.policies[0], id: "p", client_id: "c", insurance_type_id: "t" }]
    };
    expect(states(plan([policies(row)], saved))).toEqual(["exists"]);
  });
  it("asks for the order of day and month when a column shows both", () => {
    const rows = [["Dev", "9000000001", "Life", "L-1", 1, null, "05/06/2027"], ["Dev", "9000000001", "Life", "L-2", 1, null, "12/25/2027"]];
    expect(states(plan([policies(...rows)]))).toEqual(["problem", "problem"]);
    const result = plan([{ ...policies(...rows), monthFirst: true }]);
    expect(result.records.policies.map(({ due_date }) => due_date)).toEqual(["2027-05-06", "2027-12-25"]);
  });

  describe("when Excel turned only some dates of a column into days", () => {
    const row = (number: string, due: Cell) => ["Dev", "9000000001", "Life", number, 1, null, due];
    // Excel in the USA: 3 April became 4 March, and 25 December stayed as it was typed.
    const mixed = policies(row("L-1", { day: "2026-03-04" }), row("L-2", "25/12/2026"), row("L-3", { day: "2026-05-05" }), row("L-4", 46371), row("L-5", { day: "2026-03-25" }));
    const due = (excelDates?: "right" | "swapped") => plan([{ ...mixed, excelDates }]).records.policies.map(({ due_date }) => due_date);

    it("asks before it believes one that may be swapped", () => {
      const result = plan([mixed]);
      expect(states(result)).toEqual(["problem", "new", "new", "new", "new"]);
      expect(texts(result)).toMatch(/shows 4 Mar 2026 here.*swapped/);
      expect(result.rows.map(({ problems }) => problems.map(({ maybeSwapped }) => maybeSwapped))).toEqual([
        [{ shown: "2026-03-04", swapped: "2026-04-03" }], [], [], [], []
      ]);
    });
    it("does what the agent says", () => {
      expect(due("right")).toEqual(["2026-03-04", "2026-12-25", "2026-05-05", "2026-12-15", "2026-03-25"]);
      expect(due("swapped")).toEqual(["2026-04-03", "2026-12-25", "2026-05-05", "2026-12-15", "2026-03-25"]);
    });
    it("asks nothing when all dates of the column are of one kind", () => {
      expect(states(plan([policies(row("L-1", { day: "2026-03-04" }), row("L-2", null), row("L-3", "4 Mar 2026"))]))).toEqual(["new", "new", "new"]);
    });
  });

  it("says when a plain number is read as a date", () => {
    const result = plan([policies(["Dev", "9000000001", "Life", "L-1", 1, null, 45000])]);
    expect(states(result)).toEqual(["new"]);
    expect(texts(result)).toMatch(/plain number 45000 was read as the date 15 Mar 2023/);
  });
  it("does not take a formula without a result for an empty cell", () => {
    const result = plan([policies(["Dev", "9000000001", "Life", "L-1", { noResult: true }, { noResult: true }, { noResult: true }])]);
    expect(states(result)).toEqual(["problem"]);
    expect(result.rows[0].problems.map(({ field }) => field)).toEqual(["premium", "frequency", "dueDate"]);
    expect(texts(result)).toMatch(/^Premium is a formula/);
  });
  it("quotes only the beginning of a long text", () => {
    const [{ problems }] = plan([policies(["Dev", "9000000001", "Life", "L-1", "x".repeat(30_000)])]).rows;
    expect(problems[0].text.length).toBeLessThan(150);
  });
});

describe("payments", () => {
  const payments = (...rows: Cell[][]) =>
    sheet("payments", [["Name", "Mobile", "Policy No", "Due date", "Amount", "Status", "Amount received", "Paid on"], ...rows]);
  const one = (cells: Record<number, Cell>) => {
    const row: Cell[] = ["Asha Rao", null, "KA/123-4", "15/01/2027", 12000, null, null, null];
    for (const i in cells) row[i] = cells[i];
    return plan([payments(row)]);
  };

  it("adds unpaid, paid and partly paid ones", () => {
    expect(one({}).records.payments[0]).toEqual({
      ref: "new:1", policy_id: "p-1", amount_due: 12000, due_date: "2027-01-15", status: "pending", amount_paid: 0, paid_on: null
    });
    const paid = one({ 5: "Paid", 7: "20/12/2026" });
    expect(paid.records.payments[0]).toMatchObject({ status: "paid", amount_paid: 12000, paid_on: "2026-12-20" });
    expect(texts(paid)).toMatch(/amount received is empty/);
    expect(one({ 6: 5000 }).records.payments[0]).toMatchObject({ status: "pending", amount_paid: 5000 });
    expect(texts(one({ 7: "20/12/2026" }))).toMatch(/counts as paid/);
  });
  it.each([
    [{ 5: "Paid" }, /day it was paid is missing/], [{ 5: "Paid", 7: "29/12/2026" }, /after today/], [{ 5: "Due", 7: "01/12/2026" }, /not paid, but/],
    [{ 6: 12000 }, /day it was paid is missing/], [{ 5: "Paid", 6: 0, 7: "01/12/2026" }, /Amount received is missing/], [{ 4: null }, /Amount due is missing/],
    [{ 2: "KA-9" }, /no policy KA-9/], [{ 0: "Bela Shah" }, /belongs to Asha Rao/], [{ 0: "Bela Shah", 2: null }, /Enter the policy number/],
    [{ 3: "15/01/2026", 4: 11000 }, /already a payment of ₹12,000 due on 15 Jan 2026/]
  ] as [Record<number, Cell>, RegExp][])("stops at %j", (cells, reason) => {
    const result = one(cells);
    expect(states(result)).toEqual(["problem"]);
    expect(texts(result)).toMatch(reason);
    expect(result.records.payments).toEqual([]);
  });
  it("says what differs in a payment that is there", () => {
    const unpaid = { ...book, payments: [{ ...book.payments[0], status: "pending" as const, amount_paid: 0, paid_on: null }] };
    const row = ["Asha Rao", null, "KA/123-4", "15/01/2026", 12000];
    const paid = plan([payments([...row, "Paid", null, "10/01/2026"])], unpaid);
    expect(states(paid)).toEqual(["exists"]);
    expect(texts(paid)).toMatch(/not changed\. Different there: Payment status, Paid on\.$/);
    expect(texts(plan([payments([...row, "Paid", null, "10/01/2026"])]))).toMatch(/is not changed\.$/);
  });

  describe("from an export", () => {
    const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const there = (n: number, amount: number, more: object = {}) =>
      ({ id: uuid(n), policy_id: "p-1", due_date: "2026-12-05", amount_due: amount, status: "pending" as const, amount_paid: 0, paid_on: null, ...more });
    const exported = (...rows: Cell[][]) =>
      sheet("payments", [["Policy No", "Due date", "Amount", "Status", "Paid on", "PolicyDesk payment ID"], ...rows.map((cells) => ["KA/123-4", ...cells])]);
    const with_ = (...known: Book["payments"]) => ({ ...book, payments: known });
    const two = exported(["05/12/2026", 500, null, null, uuid(1)], ["05/12/2026", 500, null, null, uuid(2)], ["05/12/2026", 700, null, null, uuid(3)]);

    it("tells payments of one day apart, also where they have new ids", () => {
      expect(states(plan([two], with_(there(1, 500), there(2, 500), there(3, 700))))).toEqual(["exists", "exists", "exists"]);
      expect(states(plan([two], with_()))).toEqual(["new", "new", "new"]);
      expect(states(plan([two], with_(there(7, 700), there(8, 500), there(9, 500))))).toEqual(["exists", "exists", "exists"]);
      expect(states(plan([two], with_(there(8, 500))))).toEqual(["exists", "new", "new"]);
    });
    it("finds an old paid payment without a day by its id, and one that was moved since", () => {
      const old = exported(["05/12/2026", 500, "Paid", null, uuid(1)]);
      const known = there(1, 500, { status: "paid", amount_paid: 500 });
      expect(states(plan([old], with_(known)))).toEqual(["exists"]);
      const moved = plan([old], with_({ ...known, due_date: "2026-12-20" }));
      expect(states(moved)).toEqual(["exists"]);
      expect(texts(moved)).toMatch(/Different there: Due date\.$/);
      // The database keeps no new one without its day.
      expect(states(plan([old], with_()))).toEqual(["problem"]);
    });
    it("notices the same payment twice in the file", () => {
      const row = ["05/12/2026", 500, null, null, uuid(1)];
      expect(states(plan([exported(row, row)], with_(there(1, 500))))).toEqual(["exists", "problem"]);
      expect(states(plan([exported(row, row)], with_()))).toEqual(["new", "problem"]);
      expect(states(plan([exported(row, row)], with_(there(1, 500)), ["0:2"]))).toEqual(["left-out", "exists"]);
    });
  });

  it("recognises a payment that is there, and one that is twice in the file", () => {
    expect(states(one({ 3: "15/01/2026" }))).toEqual(["exists"]);
    const row = ["Asha Rao", null, "KA/123-4", "15/02/2027", 12000];
    expect(states(plan([payments(row, row)]))).toEqual(["new", "problem"]);
  });
  it("finds the policy by the client when there is only one, and says so", () => {
    const result = one({ 2: null });
    expect(result.records.payments[0].policy_id).toBe("p-1");
    expect(texts(result)).toMatch(/only policy of Asha Rao/);
    expect(result.policiesUsed).toEqual(["p-1"]);
  });
  it("waits for a policy of the same file that has a problem", () => {
    const policies = sheet("policies", [["Name", "Mobile", "Type", "Policy No", "Premium"], ["Dev", "9000000001", "Life", "L-1", "abc"]]);
    const result = plan([payments(["Dev", null, "L-1", "01/01/2027", 500]), policies]);
    expect(states(result)).toEqual(["problem", "problem"]);
    expect(texts(result)).toMatch(/belongs to row 2/);
  });
});

it("never leaves a reference open, whatever is wrong in the file", () => {
  const cells: Cell[] = ["Asha Rao", "Dev", "9876543210", "9000000001", "Life", "Motor", "KA/123-4", "L-1", "abc", "", null, 500, "15/01/2026", "31/02/2026", "Paid"];
  let seed = 7;
  const pick = () => cells[(seed = (seed * 48271) % 2147483647) % cells.length];
  const columns: Columns = { clientName: 0, phone: 1, insuranceType: 2, policyNumber: 3, premium: 4, amountDue: 4, dueDate: 5, paymentStatus: 6, paidOn: 5 };
  for (let run = 0; run < 300; run++) {
    const sheets = (["payments", "policies", "clients"] as const).map((kind): ImportSheet => ({
      name: kind, kind, columns, monthFirst: false, rows: Array.from({ length: 6 }, (_, i) => ({ number: i + 2, cells: Array.from({ length: 7 }, pick) }))
    }));
    const { records, rows } = plan(sheets, book, run % 3 ? [] : ["1:3", "2:4"]);
    const refs = new Set([...records.clients, ...records.insurance_types, ...records.policies].map(({ ref }) => ref));
    const known = (id: string) => refs.has(id) || !id.startsWith("new:");
    expect(records.policies.every((policy) => known(policy.client_id) && known(policy.insurance_type_id))).toBe(true);
    expect(records.payments.every((payment) => known(payment.policy_id))).toBe(true);
    const count = (kind: ImportKind) => rows.filter((row) => row.kind === kind && row.status === "new").length;
    expect([records.policies.length, records.payments.length]).toEqual([count("policies"), count("payments")]);
  }
});

describe("the spelling of new names", () => {
  const rows = [["Asha Rao", "9876543210", "HEALTH", "ACME"], ["Bela Shah", "9123456789", "Health", "Acme"], ["Dev", "9000000001", "health", "Acme"], ["Esha", "9000000002", "Health", "ACME"]];
  const names = (leftOut: string[] = []) => {
    const { records } = plan([sheet("policies", [["Client", "Phone", "Type", "Insurer"], ...rows])], emptyBook, leftOut);
    return [records.insurance_types.map(({ name }) => name), records.insurers.map(({ name }) => name)];
  };

  it("is the one that most rows have, or else the first", () => {
    expect(names()).toEqual([["Health"], ["ACME"]]);
  });
  it("does not count rows that are left out", () => {
    expect(names(["0:5", "0:3"])).toEqual([["HEALTH"], ["ACME"]]);
  });
});
