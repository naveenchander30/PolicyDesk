import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaymentForm } from "@/features/payments/payment-form";
import { fetchPolicy } from "@/features/policies/policy.queries.server";

export const metadata: Metadata = { title: "Add payment" };

export default async function NewPaymentPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const policy = await fetchPolicy(id);
  if (!policy) notFound();

  return <PaymentForm policy={policy} />;
}
