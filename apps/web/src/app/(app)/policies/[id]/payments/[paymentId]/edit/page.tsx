import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaymentCorrectionForm } from "@/features/payments/payment-correction-form";
import { fetchPayment } from "@/features/payments/payment.queries.server";
import { fetchPolicy } from "@/features/policies/policy.queries.server";

export const metadata: Metadata = { title: "Edit payment" };

export default async function EditPaymentPage({
  params
}: {
  params: Promise<{ id: string; paymentId: string }>;
}) {
  const { id, paymentId } = await params;
  const [policy, payment] = await Promise.all([fetchPolicy(id), fetchPayment(paymentId)]);
  if (!policy || payment?.policy_id !== policy.id) notFound();

  // Loaded again after a change on another device, the form starts over with what there is now.
  return <PaymentCorrectionForm key={JSON.stringify(payment)} policy={policy} payment={payment} />;
}
