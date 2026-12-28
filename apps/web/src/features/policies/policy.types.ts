import { Payment } from "@/features/payments/payment.types";

export type Policy = {
  id: string;
  client_id: string;
  insurance_type_id: string;
  policy_number?: string | null;
  signed_on?: string | null;
  expires_on?: string | null;
  premium_amount?: number | null;
  due_date?: string | null;
  frequency?: string | null;
  status: string;
  created_at: string;
};

export type PolicyInput = {
  client_id: string;
  insurance_type_id: string;
  policy_number?: string | null;
  signed_on?: string | null;
  expires_on?: string | null;
  premium_amount?: number | null;
  due_date?: string | null;
  frequency?: string | null;
  status?: string;
};

export type PolicyWithDetails = Policy & {
  insurance_types: { name: string };
  clients: { id: string; name: string };
};

export type PolicyWithHistory = PolicyWithDetails & { payments: Payment[] };

/** One policy, with what is needed to write to its client. */
export type PolicyOfClient = PolicyWithDetails & { clients: { id: string; name: string; phone: string } };

export type PolicyWithPayments = PolicyWithDetails & {
  payments: Pick<Payment, "id" | "status" | "due_date" | "amount_due" | "amount_paid">[];
};
