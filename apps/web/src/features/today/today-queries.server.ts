import { addDays, dayInIndia } from "@policydesk/shared/dates";
import { amountOwed } from "@policydesk/shared/payment-status";
import { ribbonDays, ribbonInWords, totalsByDay, type DayTotal, type RibbonDays } from "@policydesk/shared/ribbon";
import { policyFacts, type PolicyFacts } from "@policydesk/shared/rosette";
import { Payment, PaymentWithPolicy } from "@/features/payments/payment.types";
import { fetchAllRows } from "@/lib/database";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// How many payments each part of the list shows. The sums and counts above it always cover all of them.
const ROWS_PER_GROUP = 50;
const DAYS_AHEAD = 30;
const DAYS_BACK = 30;

export type TodayRow = {
  payment: Payment;
  owed: number;
  client: { id: string; name: string };
  policyNumber: string | null;
  typeName: string;
  facts: PolicyFacts;
  /** What the drawing says once this payment is paid. */
  factsOncePaid: PolicyFacts;
};

export type TodayGroup = {
  key: "late" | "week" | "later";
  rows: TodayRow[];
  /** All payments of this group, also those that are not in `rows`. */
  count: number;
  owed: number;
};

export type Today = {
  today: string;
  weekEnd: string;
  groups: TodayGroup[];
  lateClients: number;
  ribbon: { days: DayTotal[]; range: RibbonDays; words: string };
};

type OwedPayment = Pick<Payment, "status" | "amount_due" | "amount_paid"> & {
  due_date: string;
  policies: { client_id: string };
};

type PaymentOfPolicy = PaymentWithPolicy & {
  policies: { frequency?: string | null; payments: Payment[] };
};

/**
 * What is late, due this week and due in the 30 days ahead.
 *
 * The sums need every late payment, however old. They are read with few columns, 1,000 in each request, so 3,000 late
 * payments take three requests. Names and payment histories are only read for the rows on screen, with one request for
 * each part of the list.
 */
export async function getToday(): Promise<Today> {
  const supabase = await createServerSupabaseClient();
  const today = dayInIndia();
  const weekEnd = addDays(today, 7);
  const end = addDays(today, DAYS_AHEAD + 1);

  const periods = [
    { key: "late", from: null, to: today },
    { key: "week", from: today, to: addDays(weekEnd, 1) },
    { key: "later", from: addDays(weekEnd, 1), to: end }
  ] as const;

  const [owed, ...lists] = await Promise.all([
    fetchAllRows<OwedPayment>((from, to) =>
      supabase
        .from("payments")
        .select("status, due_date, amount_due, amount_paid, policies(client_id)", { count: "exact" })
        .neq("status", "paid")
        .lt("due_date", end)
        .order("due_date")
        .order("id")
        .range(from, to)
        .overrideTypes<OwedPayment[], { merge: false }>()
    ),
    ...periods.map(async ({ from, to }) => {
      let query = supabase
        .from("payments")
        .select(
          "*, policies(id, policy_number, frequency, clients(id, name), insurance_types(name), payments(id, status, due_date, paid_on))"
        )
        .neq("status", "paid")
        .lt("due_date", to);
      if (from) query = query.gte("due_date", from);

      const { data, error } = await query.order("due_date").order("id").limit(ROWS_PER_GROUP);
      if (error) throw error;
      return (data as unknown as PaymentOfPolicy[]).map((payment) => toRow(payment, today));
    })
  ]);

  const groups = periods.map(({ key, from, to }, i) => {
    const payments = owed.filter(({ due_date }) => due_date < to && (!from || due_date >= from));
    return { key, rows: lists[i], count: payments.length, owed: sum(payments.map(amountOwed)) };
  });

  const late = owed.filter(({ due_date }) => due_date < today);
  const days = totalsByDay(owed.map((payment) => ({ due_date: payment.due_date, amount: amountOwed(payment) })));

  return {
    today,
    weekEnd,
    groups: groups.filter(({ count, rows }) => count > 0 || rows.length > 0),
    lateClients: new Set(late.map(({ policies }) => policies.client_id)).size,
    ribbon: {
      days: withOlderAddedUp(days, addDays(today, -DAYS_BACK)),
      range: ribbonDays(days, today, DAYS_BACK, DAYS_AHEAD),
      words: ribbonInWords(days, today)
    }
  };
}

function toRow({ policies: { payments, frequency, ...policy }, ...payment }: PaymentOfPolicy, today: string): TodayRow {
  const paid = { ...payment, status: "paid", paid_on: today };
  const others = payments.filter(({ id }) => id !== payment.id);

  return {
    payment,
    owed: amountOwed(payment),
    client: policy.clients,
    policyNumber: policy.policy_number ?? null,
    typeName: policy.insurance_types.name,
    facts: policyFacts(payments, frequency, today, payment),
    factsOncePaid: policyFacts([...others, paid], frequency, today, paid)
  };
}

/** The ribbon only names the sum of days before it begins, so the browser does not need each of them. */
function withOlderAddedUp(days: DayTotal[], first: string): DayTotal[] {
  const older = days.filter(({ day }) => day < first);
  if (older.length === 0) return days;
  return [
    { day: addDays(first, -1), amount: sum(older.map(({ amount }) => amount)) },
    ...days.filter(({ day }) => day >= first)
  ];
}

const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);
