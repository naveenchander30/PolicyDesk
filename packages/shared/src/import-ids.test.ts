import { describe, expect, it } from "vitest";
import type { ImportKind } from "./import-fields";
import { matchColumns } from "./import-fields";
import { type Book, planImport } from "./import-plan";
import type { Cell } from "./import-values";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const none = { vehicle_number: null, insurer_id: null, signed_on: null, starts_on: null, expires_on: null, last_premium_on: null, premium_amount: 9000, frequency: "yearly", due_date: "2027-06-20" };
const book: Book = {
  clients: [
    { id: id(1), name: "Uma Asha", phone: "90000 00001", email: null },
    { id: id(2), name: "Vikas Bela", phone: "90000 00002", email: null },
    { id: id(3), name: "Arun Asha", phone: "90000 00001", email: null }
  ],
  insuranceTypes: [{ id: id(20), name: "Motor" }, { id: id(21), name: "Health" }],
  insurers: [],
  policies: [
    { ...none, id: id(10), client_id: id(1), insurance_type_id: id(20), policy_number: "P-Uma" },
    { ...none, id: id(11), client_id: id(2), insurance_type_id: id(20), policy_number: "P-Vikas" },
    { ...none, id: id(12), client_id: id(1), insurance_type_id: id(20), policy_number: null }
  ],
  payments: [{ id: id(30), policy_id: id(10), due_date: "2026-06-20", amount_due: 9000, status: "pending", amount_paid: 0, paid_on: null }]
};

function plan(kind: ImportKind, headings: string[], row: Cell[]) {
  const sheet = { name: kind, kind, columns: matchColumns(headings, kind).columns, monthFirst: false, rows: [{ number: 2, cells: row }] };
  const { rows: [planned], records } = planImport([sheet], book, { today: "2026-12-28" });
  return { status: planned.status, words: [...planned.problems.map(({ text }) => text), ...planned.notes].join(" "), records };
}

describe("a payment row with the ID of a policy", () => {
  const payment = (policy: number, name: Cell, phone: Cell, number: Cell, more: { type?: string; paymentId?: string } = {}) =>
    plan(
      "payments",
      ["PolicyDesk policy ID", "PolicyDesk payment ID", "Client name", "Phone", "Policy number", "Insurance type", "Due date", "Amount due"],
      [id(policy), more.paymentId ?? null, name, phone, number, more.type ?? null, "20/06/2027", "9000"]
    );

  it("goes to that policy when the rest of the row agrees, or says nothing", () => {
    for (const result of [payment(10, "Uma Asha", "9000000001", "P-Uma"), payment(10, null, null, null), payment(12, "Uma Asha", null, null)]) {
      expect(result).toMatchObject({ status: "new", words: "" });
    }
  });

  it("is refused when the row was copied and typed over for somebody else", () => {
    const { status, words, records } = payment(10, "Vikas Bela", "9000000002", "P-Vikas");
    expect(status).toBe("problem");
    expect(words).toBe("The ID in this row belongs to Uma Asha, policy P-Uma. Empty the ID, or correct the row.");
    expect(records.payments).toEqual([]);
  });

  it.each([
    ["only the policy number is another one", 10, "Uma Asha", "9000000001", "P-9", {}],
    ["the number is right, but the client is somebody else", 10, "Vikas Bela", "9000000002", "P-Uma", {}],
    ["only the client is somebody else", 10, "Vikas Bela", null, null, {}],
    ["the client shares the phone number with the owner", 10, "Arun Asha", "9000000001", null, {}],
    ["nobody is called that", 10, "Chitra Iyer", null, null, {}],
    ["the policy has no number, and the type is another one", 12, "Uma Asha", null, null, { type: "Health" }]
  ] as const)("is refused when %s", (_name, policy, name, phone, number, more) => {
    expect(payment(policy, name, phone, number, more)).toMatchObject({ status: "problem" });
  });

  it("accepts a client with a new name, and says so", () => {
    for (const result of [payment(10, "Uma Iyer", "9000000001", null), payment(10, "Uma Iyer", null, "P-Uma")]) {
      expect(result.status).toBe("new");
      expect(result.words).toContain("The ID belongs to Uma Asha, policy P-Uma, so this is the same policy");
      expect(result.records.payments[0].policy_id).toBe(id(10));
    }
  });

  it("still recognises an exported payment after the client got another phone number", () => {
    expect(payment(10, "Uma Asha", "9000000077", null, { paymentId: id(30) })).toMatchObject({ status: "exists" });
  });
});

describe("a policy row with IDs", () => {
  const policy = (clientId: number | null, policyId: number | null, name: Cell, phone: Cell, number: Cell, type = "Motor") =>
    plan(
      "policies",
      ["PolicyDesk client ID", "PolicyDesk policy ID", "Client name", "Phone", "Policy number", "Insurance type"],
      [clientId && id(clientId), policyId && id(policyId), name, phone, number, type]
    );

  it("does not give the policy of a new client to the client whose ID was left in", () => {
    const { status, words, records } = policy(1, null, "Chitra Iyer", "9000000003", "P-New");
    expect(status).toBe("problem");
    expect(words).toContain("The ID in this row belongs to Uma Asha, 90000 00001.");
    expect(records.policies).toEqual([]);
  });

  it("does not call a new policy known because the ID of another one was left in", () => {
    for (const result of [
      policy(1, 10, "Uma Asha", "9000000001", "P-New"),
      policy(null, 10, "Vikas Bela", "9000000002", "P-Uma"),
      policy(null, 10, "Chitra Iyer", "9000000003", "P-New"),
      policy(1, 12, "Uma Asha", "9000000001", null, "Health")
    ]) {
      expect(result.status).toBe("problem");
      expect(result.words).toContain("The ID in this row belongs to Uma Asha");
    }
  });

  it("accepts a client with a new name, and adds nobody", () => {
    for (const result of [policy(1, 10, "Uma Iyer", "9000000001", "P-Uma"), policy(null, 10, "Uma Iyer", "9000000004", "P-Uma"), policy(1, 10, "Uma Iyer", null, "P-Uma")]) {
      expect(result).toMatchObject({ status: "exists", records: { clients: [], policies: [] } });
      expect(result.words).toContain("The ID belongs to Uma Asha");
    }
  });

  it("adds a new policy to the client with the ID when only the name is new", () => {
    expect(policy(1, null, "Uma Iyer", "9000000001", "P-New").records.policies).toMatchObject([{ client_id: id(1) }]);
  });
});

describe("a client row with an ID", () => {
  const client = (name: string, phone: string) => plan("clients", ["PolicyDesk client ID", "Client name", "Phone"], [id(1), name, phone]);

  it("is refused when it is about somebody else, new or known", () => {
    for (const result of [client("Vikas Bela", "9000000002"), client("Chitra Iyer", "9000000003"), client("Arun Asha", "9000000001")]) {
      expect(result).toMatchObject({ status: "problem", records: { clients: [] } });
    }
  });

  it("stays the same client with a new name or a new phone number, and says so", () => {
    for (const result of [client("Uma Iyer", "9000000001"), client("Uma Asha", "9000000009")]) {
      expect(result.status).toBe("exists");
      expect(result.words).toContain("The ID belongs to Uma Asha, 90000 00001, so this is the same client with other details.");
    }
  });
});
