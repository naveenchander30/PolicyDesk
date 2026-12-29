// The invented client book of the demo. Dates count from today, so there is always something late and something due.

import type { Run } from "../../../supabase/tests/project.ts";

const INSURERS = ["Banyan General", "Lotus Life", "Neem Health"] as const;
type Kind = "Motor" | "Two-wheeler" | "Health" | "Life" | "Home";

type Policy = {
  kind: Kind;
  insurer: (typeof INSURERS)[number];
  number: string;
  vehicle?: string;
  premium: number;
  frequency: "monthly" | "quarterly" | "yearly";
  /** Full years since the first premium. */
  years: number;
  /** Days from today to the latest premium that is not paid. Below zero it is late. */
  due: number;
  /** Days from today to the end, for a policy that has to be renewed soon. */
  endsIn?: number;
};
type Client = { name: string; note?: string; family?: string; policies: Policy[] };

const CLIENTS: Client[] = [
  {
    name: "Asha Rao", family: "Rao family", note: "Prefers a call after 6 in the evening.",
    policies: [
      { kind: "Motor", insurer: "Banyan General", number: "BG-M-20418", vehicle: "KA 00 ZZ 0418", premium: 12400, frequency: "yearly", years: 6, due: -6 },
      { kind: "Life", insurer: "Lotus Life", number: "LL-300771", premium: 25000, frequency: "yearly", years: 11, due: 140 }
    ]
  },
  { name: "Suresh Rao", family: "Rao family", policies: [{ kind: "Health", insurer: "Neem Health", number: "NH-77015", premium: 16800, frequency: "yearly", years: 4, due: 9 }] },
  { name: "Imran Khan", note: "Wants a quote for his shop.", policies: [{ kind: "Health", insurer: "Neem Health", number: "NH-77120", premium: 18950, frequency: "yearly", years: 7, due: -2 }] },
  { name: "Meera Nair", policies: [{ kind: "Life", insurer: "Lotus Life", number: "LL-300812", premium: 2150, frequency: "monthly", years: 3, due: 3 }] },
  {
    name: "Joseph Mathew", family: "Mathew family",
    policies: [
      { kind: "Two-wheeler", insurer: "Banyan General", number: "BG-T-55120", vehicle: "KL 00 ZZ 5512", premium: 1480, frequency: "yearly", years: 2, due: 17 },
      { kind: "Life", insurer: "Lotus Life", number: "LL-300954", premium: 7300, frequency: "quarterly", years: 5, due: -19 }
    ]
  },
  { name: "Annie Mathew", family: "Mathew family", policies: [{ kind: "Health", insurer: "Neem Health", number: "NH-77391", premium: 21300, frequency: "yearly", years: 3, due: 5 }] },
  { name: "Kavita Joshi", policies: [{ kind: "Motor", insurer: "Banyan General", number: "BG-M-20533", vehicle: "MH 00 ZZ 2053", premium: 8750, frequency: "yearly", years: 1, due: 12 }] },
  { name: "Rahul Das", policies: [{ kind: "Life", insurer: "Lotus Life", number: "LL-301020", premium: 30000, frequency: "yearly", years: 8, due: 24 }] },
  {
    name: "Sunita Patil",
    policies: [
      { kind: "Motor", insurer: "Banyan General", number: "BG-M-20377", vehicle: "MH 00 ZZ 2037", premium: 9600, frequency: "yearly", years: 5, due: 51 },
      { kind: "Home", insurer: "Banyan General", number: "BG-H-10044", premium: 4200, frequency: "yearly", years: 2, due: 28, endsIn: 27 }
    ]
  },
  { name: "Arjun Menon", policies: [{ kind: "Health", insurer: "Neem Health", number: "NH-76802", premium: 14600, frequency: "yearly", years: 9, due: 13, endsIn: 12 }] },
  { name: "Farah Ali", policies: [{ kind: "Life", insurer: "Lotus Life", number: "LL-300540", premium: 42000, frequency: "yearly", years: 12, due: 210 }] },
  { name: "Vikram Singh", policies: [{ kind: "Motor", insurer: "Banyan General", number: "BG-M-20601", vehicle: "DL 00 ZZ 2060", premium: 11250, frequency: "yearly", years: 3, due: -24 }] },
  { name: "Lakshmi Iyer", policies: [{ kind: "Life", insurer: "Lotus Life", number: "LL-301133", premium: 3900, frequency: "monthly", years: 2, due: 15 }] },
  { name: "Tenzin Dorje", note: "Sold the scooter, thinks about a car.", policies: [] }
];

const RATES: Record<(typeof INSURERS)[number], [firstYear: number, renewal: number]> = {
  "Banyan General": [15, 12], "Lotus Life": [25, 5], "Neem Health": [15, 10]
};

/** Right in form, so that chats and reminders work here, but no mobile number in India begins with a 1. */
export const phoneOf = (name: string) => `+91 10000 ${String(CLIENTS.findIndex((client) => client.name === name) + 11).padStart(5, "0")}`;

/** Fills the client book of one agent, with the rights of that agent only. */
export async function addClientBook(run: Run) {
  const idOf = async (sql: string, params: unknown[]) => (await run(`${sql} returning id`, params))[0].id as string;
  const insurers = new Map<string, string>();
  const kinds = new Map<string, string>();
  const families = new Map<string, string>();

  for (const name of INSURERS) {
    const id = await idOf("insert into insurers (name) values ($1)", [name]);
    insurers.set(name, id);
    const [first, renewal] = RATES[name];
    await run("insert into commission_rates (insurer_id, first_year_rate, renewal_rate) values ($1, $2, $3)", [id, first, renewal]);
  }
  for (const name of ["Motor", "Two-wheeler", "Health", "Life", "Home"]) kinds.set(name, await idOf("insert into insurance_types (name) values ($1)", [name]));

  for (const { name, note, family, policies } of CLIENTS) {
    if (family && !families.has(family)) families.set(family, await idOf("insert into families (name) values ($1)", [family]));
    const client = await idOf("insert into clients (name, phone, email, notes, family_id) values ($1, $2, $3, $4, $5)", [
      name, phoneOf(name), `${name.toLowerCase().replace(" ", ".")}@example.test`, note ?? null, family ? families.get(family) : null
    ]);
    // Reminders go only to clients who agreed to them. One has not been asked yet.
    if (name !== "Vikram Singh") await run("insert into message_permissions (client_id, allowed, source) values ($1, true, 'in_person')", [client]);
    for (const policy of policies) {
      await run(
        `insert into policies (client_id, insurance_type_id, insurer_id, policy_number, vehicle_number, premium_amount, frequency,
           starts_on, signed_on, due_date, expires_on, auto_instalments)
         select $1, $2, $3, $4, $5, $6, $7, first.day, first.day - 4, first.day,
           case when $11::int is not null then india_today() + $11::int when not $10 then (first.day + make_interval(years => $8 + 1))::date end, true
         from (select (india_today() + $9::int - make_interval(years => $8))::date as day) first`,
        [client, kinds.get(policy.kind), insurers.get(policy.insurer), policy.number, policy.vehicle ?? null, policy.premium, policy.frequency,
          policy.years, policy.due, policy.kind === "Life", policy.endsIn ?? null]
      );
    }
    // Everything before the open premium is paid, a few days early or late as in real life.
    await run(
      `update payments a set status = 'paid', amount_paid = a.amount_due, paid_on = least(india_today(), a.due_date + (extract(doy from a.due_date)::int % 9) - 5)
       from policies p where p.id = a.policy_id and p.client_id = $1 and a.due_date < india_today() + (
         select min(d.due) from jsonb_to_recordset($2) as d(number text, due int) where d.number = p.policy_number
       )`,
      [client, JSON.stringify(policies)]
    );
  }
  // Vikram paid a part.
  await run("update payments set amount_paid = 4000 where due_date < india_today() and status <> 'paid' and amount_due = 11250", []);
}
