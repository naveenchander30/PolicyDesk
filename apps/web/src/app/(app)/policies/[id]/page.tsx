import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { currentPayment, policyFacts, rosetteInWords } from "@policydesk/shared/rosette";
import { Rosette } from "@/components/rosette";
import { OwnMessageButton } from "@/features/messages/own-message-button";
import { fetchPaymentsByPolicy } from "@/features/payments/payment.queries.server";
import { PaymentHistory } from "@/features/payments/payment-history";
import { PaymentList } from "@/features/payments/payment-list";
import { fetchPolicy } from "@/features/policies/policy.queries.server";
import { paymentsToMention } from "@/lib/messages/own-message";

export const metadata: Metadata = { title: "Policy" };

export default async function PolicyDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const policy = await fetchPolicy(id);
  if (!policy) notFound();

  const payments = await fetchPaymentsByPolicy(id);
  const today = dayInIndia();
  const current = currentPayment(payments);
  const facts = policyFacts(payments, policy.frequency, today, current);
  const words = rosetteInWords(facts, current, today);

  return (
    <div className="policy-page">
      <Link href={`/clients/${policy.client_id}`} className="back-link">
        &larr; Back to client
      </Link>

      <div className="policy-head">
        <Rosette facts={facts} typeName={policy.insurance_types.name} size={300} draws />

        <div>
          <h1>Policy {policy.policy_number || "details"}</h1>
          <p className="rosette-words">
            <b>{words.years}</b> {words.ring}
          </p>
          <div className="panel-actions">
            <OwnMessageButton client={policy.clients} payments={paymentsToMention(policy, payments)} />
            <Link href={`/policies/${id}/edit`} className="button button-secondary">Edit policy</Link>
          </div>

          <dl className="client-facts">
            <div>
              <dt>Client</dt>
              <dd><Link href={`/clients/${policy.client_id}`}>{policy.clients.name}</Link></dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>{policy.insurance_types.name}</dd>
            </div>
            <div>
              <dt>Premium</dt>
              <dd>{formatRupees(policy.premium_amount)}</dd>
            </div>
            <div>
              <dt>Due date</dt>
              <dd>{formatDate(policy.due_date)}</dd>
            </div>
            <div>
              <dt>Frequency</dt>
              <dd>{policy.frequency || "—"}</dd>
            </div>
            {policy.signed_on && (
              <div>
                <dt>Signed</dt>
                <dd>{formatDate(policy.signed_on)}</dd>
              </div>
            )}
            {policy.expires_on && (
              <div>
                <dt>Expires</dt>
                <dd>{formatDate(policy.expires_on)}</dd>
              </div>
            )}
            <div>
              <dt>Status</dt>
              <dd>{policy.status}</dd>
            </div>
          </dl>
        </div>
      </div>

      <section>
        <div className="section-heading">
          <h2>Payments</h2>
          <Link href={`/policies/${id}/payments/new`} className="button button-secondary">Add payment</Link>
        </div>
        <PaymentList payments={payments} policy={policy} />
        <PaymentHistory policyId={id} payments={payments} />
      </section>
    </div>
  );
}
