import type { Payment } from "@/features/payments/payment.types";

export interface Policy {
  id: string;
  client_id: string;
  insurance_type_id: string;
  policy_number: string | null;
  premium_amount: number | null;
  signed_on: string | null;
  expires_on: string | null;
  frequency: "monthly" | "quarterly" | "yearly" | null;
  status: "active" | "inactive";
  created_at: string;
}

export type PolicyInput = Omit<Policy, "id" | "policy_number" | "frequency" | "created_at">;

export interface PolicyWithDetails extends Policy {
  insurance_types: { name: string };
  clients: { name: string };
}

export interface PolicyWithPayments extends PolicyWithDetails {
  payments: Payment[];
}
