import type { Payment } from "@/features/payments/payment.types";

export interface Policy {
  id: string;
  client_id: string;
  insurance_type_id: string;
  policy_number: string | null;
  premium_amount: number | null;
  signed_on: string | null;
  expires_on: string | null;
  starts_on: string | null;
  frequency: string | null;
  /** The first instalment. */
  due_date: string | null;
  last_premium_on: string | null;
  /** The database creates the payments of this policy, each 60 days before it is due. */
  auto_instalments: boolean;
  /** The agent's own number of days to pay late, in place of the usual one. */
  grace_days: number | null;
  /** The policy that this one follows. */
  renews_policy_id: string | null;
  status: "active" | "inactive";
  created_at: string;
}

export type PolicyInput = Omit<Policy, "id" | "renews_policy_id" | "created_at"> & Partial<Pick<Policy, "renews_policy_id">>;

export interface PolicyWithDetails extends Policy {
  insurance_types: { name: string; category: string | null };
  clients: { name: string };
}

export interface PolicyWithPayments extends PolicyWithDetails {
  payments: Payment[];
}
