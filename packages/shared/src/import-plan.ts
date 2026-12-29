// Works out what an import would do, before anything is written. The same input
// always gives the same plan, so the server can check that the agent agreed to
// exactly what is about to happen.
import { dayInIndia, formatDate } from "./dates";
import type { Columns, Field, ImportKind } from "./import-fields";
import {
  type Cell, type DateRules, type ExcelDates, type Frequency, isExcelDate, isMonthFirstOnly, isTextDate, keyOf, type Read, type SwappedDay, readAmount, readDate, readFrequency,
  readNumber, readPaymentStatus, readPolicyStatus, readText, textOf
} from "./import-values";
import { formatRupees } from "./money";
import { whatsAppNumber } from "./phone";
import { fill, TEXTS } from "./texts";

export type ImportSheet = {
  name: string;
  kind: ImportKind;
  columns: Columns;
  monthFirst: boolean;
  /** Whether Excel understood the dates of this sheet. Left out until the agent says so. */
  excelDates?: ExcelDates;
  /** Without the headings. `number` is the row number in the file. */
  rows: { number: number; cells: Cell[] }[];
};

type Client = { id: string; name: string; phone: string; email: string | null };
type Policy = {
  id: string;
  client_id: string;
  insurance_type_id: string;
  policy_number: string | null;
  vehicle_number: string | null;
  insurer_id: string | null;
  signed_on: string | null;
  starts_on: string | null;
  expires_on: string | null;
  premium_amount: number | null;
  frequency: string | null;
  due_date: string | null;
  last_premium_on: string | null;
};
type Payment = {
  id: string;
  policy_id: string;
  due_date: string | null;
  amount_due: number | null;
  status: "pending" | "paid";
  amount_paid: number | null;
  paid_on: string | null;
};

/** What PolicyDesk has already. */
export type Book = { clients: Client[]; insuranceTypes: { id: string; name: string }[]; insurers: { id: string; name: string }[]; policies: Policy[]; payments: Payment[] };

export type RowStatus = "new" | "exists" | "problem" | "left-out";

export type PlannedRow = {
  sheet: number;
  row: number;
  kind: ImportKind;
  status: RowStatus;
  /** Why the row cannot be imported. `field` is missing when it is about the whole row. */
  problems: { field?: Field; text: string; maybeSwapped?: SwappedDay }[];
  /** Worth a look, but no reason to stop. */
  notes: string[];
  /** The row as it was understood. */
  values: Partial<Record<Field, string>>;
};

/** New records. They point at each other and at existing ones through "new:12" or an id. */
export type NewRecords = {
  insurers: { ref: string; name: string }[];
  insurance_types: { ref: string; name: string }[];
  clients: { ref: string; name: string; phone: string; email: string | null; notes: string | null }[];
  policies: ({ ref: string; frequency: Frequency | null; status: "active" | "inactive" } & Omit<Policy, "id" | "frequency">)[];
  payments: {
    ref: string;
    policy_id: string;
    amount_due: number;
    due_date: string | null;
    status: "pending" | "paid";
    amount_paid: number;
    paid_on: string | null;
  }[];
};

export type ImportPlan = {
  rows: PlannedRow[];
  records: NewRecords;
  /** Policies in PolicyDesk that the file has payments for. Their payments have to be in the book. */
  policiesUsed: string[];
};

/** A record that comes from the file remembers its row. A bad row is not imported, and nothing can hang on it. */
type Known<T> = T & { row?: { number: number; isBad: boolean } };

const texts = TEXTS.import;
const labels = TEXTS.importFields;
const nameKey = (name: string) => keyOf(name.replace(/^(mr|mrs|ms|dr|smt|shri|sri|kum)\.?\s+/i, ""));
const phoneKey = (phone: string) => whatsAppNumber(phone) ?? keyOf(phone);
const rank: Record<ImportKind, number> = { clients: 0, policies: 1, payments: 2 };
const isGood = (record: Known<object>) => !record.row?.isBad;
/** What will be imported or exists comes before what will not. */
const goodOnes = <T extends object>(records: Known<T>[]) => (records.some(isGood) ? records.filter(isGood) : records);

class Lists<T> {
  private lists = new Map<string, T[]>();
  add(key: string, item: T) {
    const list = this.lists.get(key);
    if (list) list.push(item);
    else this.lists.set(key, [item]);
  }
  get(key: string): T[] {
    return this.lists.get(key) ?? [];
  }
}

const DATE_FIELDS = ["signedOn", "startsOn", "expiresOn", "dueDate", "lastPremiumOn", "paidOn"] as const;
type DateField = (typeof DATE_FIELDS)[number];

export function planImport(
  sheets: ImportSheet[],
  book: Book,
  { leftOut = new Set<string>(), today = dayInIndia(), eachRow = () => {} }: {
    leftOut?: Set<string>;
    today?: string;
    /** Called before every row. The caller can throw here, to stop a file that takes too long. */
    eachRow?: () => void;
  } = {}
): ImportPlan {
  const rows: PlannedRow[] = [];
  const records: NewRecords = { insurers: [], insurance_types: [], clients: [], policies: [], payments: [] };
  const policiesUsed = new Set<string>();
  let count = 0;
  const nextRef = () => `new:${++count}`;

  // Everything known so far, from PolicyDesk and from earlier rows.
  const clientsById = new Map<string, Known<Client>>();
  const clientsByName = new Lists<Known<Client>>();
  const clientsByPhone = new Lists<Known<Client>>();
  const types = new Map(book.insuranceTypes.map((type) => [keyOf(type.name), type]));
  const insurers = new Map(book.insurers.map((insurer) => [keyOf(insurer.name), insurer]));
  const typeSpelling = spellings("insuranceType");
  const insurerSpelling = spellings("insurer");
  const policiesById = new Map<string, Known<Policy>>();
  const policiesByNumber = new Lists<Known<Policy>>();
  const policiesByClient = new Lists<Known<Policy>>();
  const paymentsByPolicy = new Lists<Known<Payment> & { fileId?: string | null }>();
  const paymentsById = new Map(book.payments.map((payment) => [payment.id, payment]));
  /** Payments in PolicyDesk that a row of the file stands for, with the id that this row has in the file. */
  const taken = new Map<string, string>();

  /** How to write a name that is new: as most rows do, and not as the first one happens to. */
  function spellings(field: Field) {
    const counts = new Map<string, Map<string, number>>();
    sheets.forEach(({ kind, columns, rows: lines }, index) => {
      if (kind !== "policies" || columns[field] === undefined) return;
      for (const { number, cells } of lines) {
        const name = textOf(cells[columns[field]]);
        if (!name || leftOut.has(`${index}:${number}`)) continue;
        const same = counts.get(keyOf(name)) ?? new Map<string, number>();
        counts.set(keyOf(name), same.set(name, (same.get(name) ?? 0) + 1));
      }
    });
    return (name: string) => {
      let [best, most] = [name, 0];
      for (const [spelling, count] of counts.get(keyOf(name)) ?? []) if (count > most) [best, most] = [spelling, count];
      return best;
    };
  }

  /** `fileId` is the id in an export. After a restore the record has a new one, but the file still points at the old one. */
  function rememberClient(client: Known<Client>, fileId?: string | null) {
    clientsByName.add(nameKey(client.name), client);
    clientsByPhone.add(phoneKey(client.phone), client);
    for (const id of [client.id, fileId]) if (id && !(clientsById.has(id) && isGood(clientsById.get(id)!))) clientsById.set(id, client);
  }
  function rememberPolicy(policy: Known<Policy>, fileId?: string | null) {
    if (policy.policy_number) policiesByNumber.add(keyOf(policy.policy_number), policy);
    policiesByClient.add(policy.client_id, policy);
    for (const id of [policy.id, fileId]) if (id && !(policiesById.has(id) && isGood(policiesById.get(id)!))) policiesById.set(id, policy);
  }
  book.clients.forEach((client) => rememberClient(client));
  book.policies.forEach((policy) => rememberPolicy(policy));
  book.payments.forEach((payment) => paymentsByPolicy.add(payment.policy_id, payment));

  function planRow(sheetIndex: number, number: number, cells: Cell[], rules: Record<DateField, DateRules>) {
    const { kind, columns } = sheets[sheetIndex];
    const planned: PlannedRow = { sheet: sheetIndex, row: number, kind, status: "new", problems: [], notes: [], values: {} };
    rows.push(planned);
    const { problems, notes, values } = planned;
    const isLeftOut = leftOut.has(`${sheetIndex}:${number}`);
    // The records this row adds: how others find them, and what is written.
    const adds: { record: Known<object>; remember?: () => void; write: () => void }[] = [];

    const cell = (field: Field): Cell => {
      const found = cells[columns[field] ?? -1] ?? null;
      if (!found || typeof found !== "object" || !("noResult" in found)) return found;
      if (isClear(field)) problem(fill(texts.noResult, { field: labels[field] }), field);
      return null;
    };
    const id = (field: Field) => idIn(cell(field));
    const problem = (text: string, field?: Field, maybeSwapped?: SwappedDay) =>
      void problems.push({ ...(field && { field }), text, ...(maybeSwapped && { maybeSwapped }) });
    const isClear = (field: Field) => !problems.some((other) => other.field === field);
    function need(field: Field, value: unknown) {
      if (value === null && isClear(field)) problem(fill(texts.missing, { field: labels[field] }), field);
    }
    function take<T>(field: Field, read: Read<T>, show: (value: T) => string = String): T | null {
      if (read.problem) problem(read.problem, field, read.maybeSwapped);
      if (read.note) notes.push(read.note);
      if (read.value !== null) values[field] = show(read.value);
      return read.value;
    }
    const text = (field: Field, most?: number) => take(field, readText(cell(field), labels[field], most));
    const code = (field: Field) => take(field, readNumber(cell(field), labels[field]));
    const date = (field: DateField) => take(field, readDate(cell(field), rules[field]), formatDate);
    function belongsTo(record: Known<object>) {
      if (!isGood(record)) problem(fill(texts.dependsOnRow, { row: record.row!.number }));
    }

    // A row that was copied still has the IDs of the row it was copied from. What it says about the client or the policy
    // then contradicts them, and a payment would land on somebody else. One thing may be new since the export, such as
    // the name of a client.
    const isNamed = (client: Client, name: string | null, phone: string | null) =>
      (!name || nameKey(client.name) === nameKey(name)) && (!phone || phoneKey(client.phone) === phoneKey(phone));
    /** Whether the row names another client than the one with its ID. */
    const namesOther = (client: Known<Client>, name: string | null, phone: string | null) =>
      !isNamed(client, name, phone) &&
      (phone ? clientsByPhone.get(phoneKey(phone)) : clientsByName.get(nameKey(name!))).some((other) => other !== client && isNamed(other, name, phone));
    const isNumbered = (policy: Policy, policyNumber: string) => policy.policy_number !== null && keyOf(policy.policy_number) === keyOf(policyNumber);
    const wordsFor = (policy: Known<Policy>) => ({
      name: clientsById.get(policy.client_id)!.name,
      policy: policy.policy_number ? fill(texts.policyNumbered, { number: policy.policy_number }) : texts.policyUnnumbered
    });

    /** The client this row names: a known one, or a new one. Null when that is not clear, with the problem noted. */
    function findOrAddClient(): Known<Client> | null {
      const name = text("clientName", 200);
      const phone = code("phone");
      const email = text("email", 254);
      const notesOfClient = kind === "clients" ? take("notes", readNotes(cell("notes"))) : null;

      const exact = clientsById.get(id("clientId") ?? "");
      if (exact && isGood(exact)) {
        const isPhone = phone !== null && isNamed(exact, null, phone);
        const ownsPolicy = kind === "policies" && policiesByNumber.get(keyOf(textOf(cell("policyNumber")))).some(({ client_id }) => client_id === exact.id);
        // A list of clients only says that this one is there, so another phone number does no harm.
        const isSameName = kind === "clients" && name !== null && isNamed(exact, name, null);
        if (!isNamed(exact, name, phone)) {
          if (namesOther(exact, name, phone) || !(isPhone || ownsPolicy || isSameName)) {
            problem(fill(texts.idOfClient, { name: exact.name, phone: exact.phone }));
            return null;
          }
          notes.push(fill(texts.renamedClient, { name: exact.name, phone: exact.phone }));
        }
        return exact;
      }
      need("clientName", name);
      if (kind === "clients") need("phone", phone);
      if (!name || !isClear("phone")) return null;

      const namesakes = clientsByName.get(nameKey(name));
      if (!phone) {
        const [only, ...more] = goodOnes(namesakes);
        if (!only || more.length > 0) {
          problem(fill(only ? texts.clientSeveral : texts.phoneForNew, { name }), "phone");
          return null;
        }
        belongsTo(only);
        notes.push(fill(texts.clientByName, { name: only.name, phone: only.phone }));
        return only;
      }

      const samePhone = clientsByPhone.get(phoneKey(phone)).filter(isGood);
      const same = samePhone.find((client) => nameKey(client.name) === nameKey(name));
      if (same) return same;

      if (samePhone.length > 0) notes.push(fill(texts.samePhone, { name: samePhone[0].name }));
      if (!whatsAppNumber(phone)) notes.push(texts.phoneUnusable);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) notes.push(texts.emailOdd);
      const client: Known<Client> = { id: nextRef(), name, phone, email, row: { number, isBad: false } };
      adds.push({
        record: client,
        remember: () => rememberClient(client, id("clientId")),
        write: () => records.clients.push({ ref: client.id, name, phone, email, notes: notesOfClient })
      });
      return client;
    }

    function planClient() {
      const client = findOrAddClient();
      if (!client) return;
      if (!client.row) {
        planned.status = "exists";
        notes.push(texts.clientThere);
      } else if (client.row.number !== number || adds.length === 0) {
        problem(fill(texts.clientInFile, { row: client.row.number }));
      }
    }

    function planPolicy() {
      const client = findOrAddClient();
      const typeName = text("insuranceType", 100);
      const insurerName = text("insurer", 100);
      const policyNumber = code("policyNumber");
      const insurer = insurerName ? insurers.get(keyOf(insurerName)) : undefined;
      const facts = {
        policy_number: policyNumber,
        vehicle_number: code("vehicleNumber"),
        insurer_id: insurer?.id ?? (insurerName ? nextRef() : null),
        signed_on: date("signedOn"),
        starts_on: date("startsOn"),
        expires_on: date("expiresOn"),
        premium_amount: take("premium", readAmount(cell("premium")), formatRupees),
        frequency: take("frequency", readFrequency(cell("frequency")), (value) => TEXTS.frequency[value]),
        due_date: date("dueDate"),
        last_premium_on: date("lastPremiumOn")
      };
      const status = take("policyStatus", readPolicyStatus(cell("policyStatus")), (value) => TEXTS.policyStatus[value]) ?? "active";
      need("insuranceType", typeName);
      const startsOn = facts.starts_on ?? facts.signed_on;
      if (startsOn && facts.expires_on && facts.expires_on < startsOn) problem(texts.endBeforeStart, "expiresOn");
      if (!client || !typeName) return;

      const type = types.get(keyOf(typeName));
      const sameNumber = policyNumber ? policiesByNumber.get(keyOf(policyNumber)).filter(isGood) : [];
      const exact = policiesById.get(id("policyId") ?? "");
      if (exact && isGood(exact)) {
        const isSame = policyNumber ? isNumbered(exact, policyNumber) : !type || exact.insurance_type_id === type.id;
        const isNewClient = client.row?.number === number;
        if (!isSame || (exact.client_id !== client.id && !(isNewClient && policyNumber))) return problem(fill(texts.idOfPolicy, wordsFor(exact)));
        if (exact.client_id !== client.id) {
          // The client was only given another name, so there is no new one to add.
          adds.length = 0;
          notes.splice(0, notes.length, fill(texts.renamedPolicy, wordsFor(exact)));
        }
      }
      const known =
        (exact && isGood(exact) ? exact : undefined) ??
        (policyNumber
          ? sameNumber.find((policy) => policy.client_id === client.id)
          : policiesByClient.get(client.id).filter(isGood).find((policy) =>
              !policy.policy_number && policy.insurance_type_id === type?.id && policy.signed_on === facts.signed_on &&
              policy.due_date === facts.due_date && policy.premium_amount === facts.premium_amount
            ));

      if (known?.row) return problem(fill(texts.policyInFile, { row: known.row.number }));
      if (known) {
        const compared: [Field, keyof typeof facts][] = [
          ["premium", "premium_amount"], ["frequency", "frequency"], ["dueDate", "due_date"], ["signedOn", "signed_on"], ["startsOn", "starts_on"],
          ["expiresOn", "expires_on"], ["lastPremiumOn", "last_premium_on"], ["vehicleNumber", "vehicle_number"], ["insurer", "insurer_id"]
        ];
        const different = compared.filter(([, column]) => facts[column] !== null && facts[column] !== known[column]);
        planned.status = "exists";
        notes.push(
          different.length > 0
            ? fill(texts.policyThereDiffers, { fields: different.map(([field]) => labels[field]).join(", ") })
            : texts.policyThere
        );
        return;
      }
      if (sameNumber.length > 0) {
        const other = clientsById.get(sameNumber[0].client_id)!;
        return problem(fill(texts.policyElsewhere, { number: policyNumber!, name: other.name }), "policyNumber");
      }

      if (client.row?.number === number) notes.push(texts.clientNew);
      if (!policyNumber) notes.push(texts.policyNoNumber);
      const typeId = type?.id ?? nextRef();
      if (!type) {
        const name = typeSpelling(typeName);
        notes.push(fill(texts.typeNew, { name }));
        adds.push({
          record: {},
          write: () => {
            types.set(keyOf(name), { id: typeId, name });
            records.insurance_types.push({ ref: typeId, name });
          }
        });
      }
      if (insurerName && !insurer) {
        const name = insurerSpelling(insurerName);
        notes.push(fill(texts.insurerNew, { name }));
        adds.push({
          record: {},
          write: () => {
            insurers.set(keyOf(name), { id: facts.insurer_id!, name });
            records.insurers.push({ ref: facts.insurer_id!, name });
          }
        });
      }
      const policy: Known<Policy> = { id: nextRef(), client_id: client.id, insurance_type_id: typeId, ...facts, row: { number, isBad: false } };
      adds.push({
        record: policy,
        remember: () => rememberPolicy(policy, id("policyId")),
        write: () => records.policies.push({ ref: policy.id, client_id: client.id, insurance_type_id: typeId, ...facts, status })
      });
    }

    /** The policy this payment belongs to. A client in the row has to fit, or a mistyped number would hit somebody else. */
    function findPolicy(): Known<Policy> | null {
      const name = text("clientName", 200);
      const phone = code("phone");
      const typeName = text("insuranceType", 100);
      const policyNumber = code("policyNumber");
      const exact = policiesById.get(id("policyId") ?? "");
      if (exact) {
        const owner = clientsById.get(exact.client_id)!;
        const typeOfRow = types.get(keyOf(typeName ?? ""));
        const isSame = policyNumber ? isNumbered(exact, policyNumber) : !typeOfRow || exact.insurance_type_id === typeOfRow.id;
        const isThere = paymentsById.get(id("paymentId") ?? "")?.policy_id === exact.id;
        const isRenamed = policyNumber || (phone && isNamed(owner, null, phone)) || (isThere && isNamed(owner, name, null));
        if (!isSame || (!isNamed(owner, name, phone) && (namesOther(owner, name, phone) || !isRenamed))) {
          problem(fill(texts.idOfPolicy, wordsFor(exact)));
          return null;
        }
        if (!isNamed(owner, name, phone)) notes.push(fill(texts.renamedPolicy, wordsFor(exact)));
        return exact;
      }
      if (!isClear("policyNumber") || !isClear("phone")) return null;

      const isOfClient = ({ client_id }: Policy) => {
        const client = clientsById.get(client_id)!;
        return (!name || nameKey(client.name) === nameKey(name)) && (!phone || phoneKey(client.phone) === phoneKey(phone));
      };
      const typeId = types.get(keyOf(typeName ?? ""))?.id;

      if (policyNumber) {
        const sameNumber = policiesByNumber.get(keyOf(policyNumber));
        const fitting = goodOnes(sameNumber.filter(isOfClient));
        if (fitting.length === 1) return fitting[0];
        const owner = sameNumber.length > 0 && clientsById.get(sameNumber[0].client_id)!.name;
        if (!owner) problem(fill(texts.policyUnknown, { number: policyNumber }), "policyNumber");
        else if (fitting.length === 0) problem(fill(texts.policyElsewhere, { number: policyNumber, name: owner }), "policyNumber");
        else problem(texts.policySeveral, "policyNumber");
        return null;
      }

      const named = phone ? clientsByPhone.get(phoneKey(phone)) : name ? clientsByName.get(nameKey(name)) : [];
      const ofClient = goodOnes(named.flatMap((client) => policiesByClient.get(client.id)).filter(isOfClient));
      const ofType = ofClient.filter((policy) => policy.insurance_type_id === typeId);
      const fitting = ofType.length > 0 ? ofType : ofClient;
      if (fitting.length !== 1) {
        problem(fitting.length > 1 ? texts.policySeveral : texts.policyMissing, "policyNumber");
        return null;
      }
      notes.push(fill(texts.policyByClient, { name: clientsById.get(fitting[0].client_id)!.name }));
      return fitting[0];
    }

    function planPayment() {
      const policy = findPolicy();
      if (policy) belongsTo(policy);
      if (policy && !policy.row) policiesUsed.add(policy.id);

      const amountDue = take("amountDue", readAmount(cell("amountDue")), formatRupees);
      const dueDate = date("dueDate");
      const paidOn = date("paidOn");
      let amountPaid = take("amountPaid", readAmount(cell("amountPaid"), { allowZero: true }), formatRupees);
      let status = take("paymentStatus", readPaymentStatus(cell("paymentStatus")), (value) => TEXTS.paymentStatus[value]);
      const fileId = id("paymentId");

      const received = amountPaid;

      function isThere(known: Payment) {
        const compared: [Field, unknown, unknown][] = [
          ["dueDate", dueDate, known.due_date], ["amountDue", amountDue, known.amount_due],
          ["paymentStatus", status ?? (paidOn ? "paid" : null), known.status],
          // Nothing received is written as 0 and as an empty cell.
          ["amountPaid", received, known.amount_paid ?? 0], ["paidOn", paidOn, known.paid_on]
        ];
        const different = compared.filter(([, inFile, there]) => inFile !== null && inFile !== there);
        planned.status = "exists";
        notes.splice(
          0, notes.length,
          different.length > 0
            ? fill(texts.paymentThereDiffers, { fields: different.map(([field]) => labels[field]).join(", ") })
            : texts.paymentThere
        );
      }

      // Its id says which one it is, whatever else has changed since the export.
      const exact = paymentsById.get(fileId ?? "");
      if (exact) {
        if (taken.has(exact.id)) return problem(texts.paymentTwice);
        if (!isLeftOut) taken.set(exact.id, exact.id);
        return isThere(exact);
      }
      need("amountDue", amountDue);

      if (!status && paidOn) {
        status = "paid";
        notes.push(texts.paidAssumed);
      }
      if (status === "paid") {
        if (!paidOn && isClear("paidOn")) problem(texts.paidWithoutDay, "paidOn");
        if (paidOn && paidOn > today) problem(texts.paidLater, "paidOn");
        if (amountPaid === 0) need("amountPaid", null);
        if (amountPaid === null && isClear("amountPaid")) {
          amountPaid = amountDue;
          notes.push(texts.receivedAssumed);
        }
      } else {
        if (paidOn) problem(texts.unpaidWithDay, "paidOn");
        if (amountPaid && amountDue && amountPaid >= amountDue) problem(texts.paidWithoutDay, "paidOn");
        if (!dueDate && isClear("dueDate")) notes.push(texts.noDueDate);
      }
      if (!policy || amountDue === null || !isClear("dueDate")) return;

      const payment: Known<Payment> & { fileId: string | null } = {
        id: nextRef(), policy_id: policy.id, due_date: dueDate, amount_due: amountDue, status: status ?? "pending",
        // What was received for an unpaid payment is a part of it, and lowers what is owed.
        amount_paid: amountPaid ?? 0, paid_on: status === "paid" ? paidOn : null, row: { number, isBad: false }, fileId
      };
      const onThatDay = paymentsByPolicy.get(policy.id).filter(isGood).filter((other) =>
        other.due_date === dueDate && (dueDate !== null || (other.amount_due === amountDue && other.paid_on === payment.paid_on)) &&
        // An export can hold two payments of one policy for one day. Their ids tell them apart, also in a
        // PolicyDesk where they have new ones.
        !(fileId && (other.row ? other.fileId && other.fileId !== fileId : taken.has(other.id) && taken.get(other.id) !== fileId))
      );
      const same = onThatDay.find((other) => other.amount_due === amountDue) ?? onThatDay[0];
      if (same?.row) return problem(fill(texts.paymentInFile, { row: same.row.number }));
      if (same && same.amount_due !== amountDue) {
        return problem(fill(texts.paymentDiffers, { amount: formatRupees(same.amount_due), day: formatDate(same.due_date) }), "amountDue");
      }
      if (same) {
        if (fileId && !isLeftOut) taken.set(same.id, fileId);
        return isThere(same);
      }
      adds.push({
        record: payment,
        remember: () => paymentsByPolicy.add(policy.id, payment),
        write: () => records.payments.push({
          ref: payment.id, policy_id: policy.id, amount_due: amountDue, due_date: dueDate, status: payment.status,
          amount_paid: amountPaid ?? 0, paid_on: payment.paid_on
        })
      });
    }

    ({ clients: planClient, policies: planPolicy, payments: planPayment })[kind]();

    if (isLeftOut) {
      planned.status = "left-out";
      problems.length = 0;
      notes.splice(0, notes.length, texts.leftOut);
    } else if (problems.length > 0) {
      planned.status = "problem";
    }
    const isBad = planned.status === "left-out" || planned.status === "problem";
    for (const { record, remember, write } of adds) {
      if (isBad && record.row) record.row.isBad = true;
      // Also for a bad row, so that others can say what they are waiting for.
      remember?.();
      if (!isBad) write();
    }
  }

  // Clients first, then policies, then payments, so that a row finds what it belongs to wherever it stands in the file.
  const order = sheets.map((_, i) => i).sort((a, b) => rank[sheets[a].kind] - rank[sheets[b].kind] || a - b);
  for (const index of order) {
    const { columns, monthFirst, excelDates, rows: lines } = sheets[index];
    const some = (field: DateField, test: (cell: Cell | undefined) => boolean) =>
      columns[field] !== undefined && lines.some(({ cells }) => test(cells[columns[field]!]));
    const rules = Object.fromEntries(
      DATE_FIELDS.map((field) => [
        field,
        {
          monthFirst,
          isMixed: !monthFirst && some(field, isMonthFirstOnly),
          isHalfText: some(field, isExcelDate) && some(field, isTextDate),
          excelDates,
          thisYear: Number(today.slice(0, 4))
        }
      ])
    ) as Record<DateField, DateRules>;
    for (const { number, cells } of lines) {
      eachRow();
      planRow(index, number, cells, rules);
    }
  }

  rows.sort((a, b) => a.sheet - b.sheet || a.row - b.row);
  return { rows, records, policiesUsed: [...policiesUsed] };
}

/** An id from an export. Anything else in that column is ignored. */
const idIn = (cell: Cell) => {
  const text = typeof cell === "string" ? cell.trim().toLowerCase() : "";
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(text) ? text : null;
};

/** Notes may have several lines. */
function readNotes(cell: Cell): Read<string> {
  if (typeof cell !== "string") return readText(cell, TEXTS.importFields.notes, 5000);
  const lines = cell.split(/\r\n|\r|\n/).map((line) => readText(line, TEXTS.importFields.notes, 5000));
  const problem = lines.find((line) => line.problem)?.problem;
  return problem ? { value: null, problem } : { value: lines.map((line) => line.value ?? "").join("\n").trim() || null };
}
