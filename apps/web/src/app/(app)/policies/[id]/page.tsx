import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchPolicy } from "@/features/policies/policy.queries.server";
import { fetchPaymentsByPolicy } from "@/features/payments/payment.queries.server";
import { PaymentList } from "@/features/payments/payment-list";
import { OwnMessageButton } from "@/features/messages/own-message-button";
import { paymentsToMention } from "@/lib/messages/own-message";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";

export default async function PolicyDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const policy = await fetchPolicy(id);
  if (!policy) notFound();

  const payments = await fetchPaymentsByPolicy(id);

  return (
    <div>
      <Link href={`/clients/${policy.client_id}`} className="back-link">
        &larr; Back to client
      </Link>
      <h1>Policy {policy.policy_number || "Details"}</h1>

      <dl className="detail-list">
        <dt>Client</dt>
        <dd>{policy.clients.name}</dd>

        <dt>Type</dt>
        <dd>{policy.insurance_types.name}</dd>

        <dt>Premium</dt>
        <dd>{formatRupees(policy.premium_amount)}</dd>

        <dt>Due date</dt>
        <dd>{formatDate(policy.due_date)}</dd>

        <dt>Frequency</dt>
        <dd>{policy.frequency || "—"}</dd>

        {policy.signed_on && (
          <>
            <dt>Signed</dt>
            <dd>{formatDate(policy.signed_on)}</dd>
          </>
        )}

        {policy.expires_on && (
          <>
            <dt>Expires</dt>
            <dd>{formatDate(policy.expires_on)}</dd>
          </>
        )}

        <dt>Status</dt>
        <dd>{policy.status}</dd>
      </dl>

      <div className="form-actions">
        <OwnMessageButton client={policy.clients} payments={paymentsToMention(policy, payments)} />
      </div>

      <h2>Payments</h2>
      <PaymentList payments={payments} policy={policy} />
    </div>
  );
}
