import { amountOwed } from "@policydesk/shared/payment-status";
import { PolicyWithPayments } from "@/features/policies/policy.types";
import { formatRupees } from "@policydesk/shared/money";

type Props = {
  policies: PolicyWithPayments[];
};

const sum = (amounts: (number | null | undefined)[]) =>
  amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0);

export function ClientPaymentSummary({ policies }: Props) {
  if (policies.length === 0) {
    return <p className="quiet">No payments recorded yet.</p>;
  }

  return (
    <section>
      <h2>Payment summary</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Policy #</th>
              <th>Type</th>
              <th className="amount">Premium</th>
              <th className="amount">Total due</th>
              <th className="amount">Paid</th>
              <th className="amount">Remaining</th>
            </tr>
          </thead>
          <tbody>
            {policies.map((policy) => (
              <tr key={policy.id}>
                <td className="long-text" data-label="Policy #">{policy.policy_number || "—"}</td>
                <td className="long-text" data-label="Type">{policy.insurance_types.name}</td>
                <td className="amount" data-label="Premium">{formatRupees(policy.premium_amount)}</td>
                <td className="amount" data-label="Total due">{formatRupees(sum(policy.payments.map((p) => p.amount_due)))}</td>
                <td className="amount" data-label="Paid">{formatRupees(sum(policy.payments.map((p) => p.amount_paid)))}</td>
                <td className="amount" data-label="Remaining">{formatRupees(sum(policy.payments.map(amountOwed)))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        <strong>
          Total remaining: {formatRupees(sum(policies.flatMap((policy) => policy.payments.map(amountOwed))))}
        </strong>
      </p>
    </section>
  );
}
