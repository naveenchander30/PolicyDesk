// Lists of what is due in a week or a month, to print, to send to oneself, and to
// tell a client or the contact of a family.
import { addDays, dayInIndia, formatDate, monthRange } from "./dates";
import { formatRupees } from "./money";
import { fill, TEXTS } from "./texts";

const texts = TEXTS.due;

/** One line of the database's due_list(). */
export type DueRow = {
  payment_id: string;
  due_date: string;
  owed: number;
  policy_id: string;
  policy_number: string | null;
  vehicle_number: string | null;
  insurance_type: string;
  client_id: string;
  client_name: string;
  client_phone: string;
  family_id: string | null;
  family_name: string | null;
  contact_id: string | null;
  contact_name: string | null;
  contact_phone: string | null;
};

export type DueRange = { from: string; until: string };

/** The week from Monday to Sunday, or the month, that a day is in. */
export function dueRange(span: "week" | "month", day: string = dayInIndia()): DueRange {
  if (span === "month") {
    const { start, nextStart } = monthRange(day);
    return { from: start, until: addDays(nextStart, -1) };
  }
  const from = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  return { from, until: addDays(from, 6) };
}

export type DueGroup = {
  /** The client or the family. */
  id: string;
  /** The person it goes to. Their answer about messages counts. */
  clientId: string;
  name: string;
  phone: string;
  /** Set when the message goes to the contact of a family. */
  familyName: string | null;
  rows: DueRow[];
  total: number;
};

/** One group per person to write to: the contact of a family, or else the client. In the order of the first due day. */
export function groupDue(rows: DueRow[]): DueGroup[] {
  const groups = new Map<string, DueGroup>();
  for (const row of rows) {
    const isFamily = row.family_id !== null && row.contact_id !== null && row.contact_name !== null && row.contact_phone !== null;
    const id = isFamily ? row.family_id! : row.client_id;
    const group = groups.get(id) ?? {
      id,
      clientId: isFamily ? row.contact_id! : row.client_id,
      name: isFamily ? row.contact_name! : row.client_name,
      phone: isFamily ? row.contact_phone! : row.client_phone,
      familyName: isFamily ? row.family_name : null,
      rows: [],
      total: 0
    };
    group.rows.push(row);
    group.total = sum(group.rows);
    groups.set(id, group);
  }
  return [...groups.values()];
}

/** In paise, so that no rounding adds up. */
const sum = (rows: DueRow[]) => rows.reduce((paise, { owed }) => paise + Math.round(owed * 100), 0) / 100;
const oneLine = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
const policyOf = (row: DueRow) => [row.insurance_type, row.policy_number, row.vehicle_number].map(oneLine).filter(Boolean).join(" ");

/**
 * The whole list as text for the agent, for example to send to their own WhatsApp.
 * In several parts when it is long, split between lines, because long messages are cut off.
 */
export function dueListTexts(
  rows: DueRow[],
  range: DueRange,
  { withOverdue = false, today = dayInIndia(), longest = 3000 } = {}
): string[] {
  const days = { from: formatDate(range.from), until: formatDate(range.until) };
  if (rows.length === 0) return [fill(texts.none, days)];

  const lines = rows.map((row) => {
    const line = fill(texts.line, {
      day: formatDate(row.due_date), name: oneLine(row.client_name), policy: policyOf(row),
      amount: formatRupees(row.owed), phone: oneLine(row.client_phone)
    });
    return row.due_date < today ? fill(texts.overdue, { line }) : line;
  });
  const title = fill(withOverdue ? texts.titleOverdue : texts.title, days);
  const total = fill(rows.length === 1 ? texts.totalOne : texts.total, { amount: formatRupees(sum(rows)), count: rows.length });

  const parts: string[][] = [[]];
  let length = 0;
  for (const line of [total, ...lines]) {
    if (length + line.length > longest && parts.at(-1)!.length > 0) {
      parts.push([]);
      length = 0;
    }
    parts.at(-1)!.push(line);
    length += line.length + 1;
  }
  return parts.map((part, i) => {
    const head = parts.length > 1 ? `${title}\n${fill(texts.part, { part: i + 1, parts: parts.length })}` : title;
    return `${head}\n\n${part.join("\n")}`;
  });
}

/** The ready text for a client, or for the contact of a family, who also learns whose policy it is. */
export function dueMessage(group: DueGroup): string {
  const items = group.rows.map((row) =>
    fill(group.familyName === null ? texts.item : texts.itemFor, {
      name: oneLine(row.client_name), policy: policyOf(row), amount: formatRupees(row.owed), day: formatDate(row.due_date)
    })
  );
  const hello = fill(items.length === 1 ? texts.helloOne : texts.hello, { name: oneLine(group.name) });
  return [hello, ...items, texts.thanks].join("\n");
}
