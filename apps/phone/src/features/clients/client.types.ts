import type { Payment } from "@/features/payments/payment.types";
import type { Policy } from "@/features/policies/policy.types";

export interface Client {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  notes: string | null;
  created_at: string;
}

export type ClientInput = Pick<Client, "name" | "phone" | "email" | "notes">;

export interface ClientWithPolicies extends Client {
  policies: (Policy & {
    insurance_types: { name: string };
    payments: Pick<Payment, "status" | "amount_due" | "amount_paid">[];
  })[];
}
