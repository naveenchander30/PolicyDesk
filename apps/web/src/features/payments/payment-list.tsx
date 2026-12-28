import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { OwnMessageButton } from "@/features/messages/own-message-button";
import { paymentsToMention } from "@/lib/messages/own-message";
import { MarkPaidButton } from "./mark-paid-button";
import { paymentState } from "@policydesk/shared/payment-status";
import { PolicyOfClient } from "@/features/policies/policy.types";
import { Payment } from "./payment.types";

export interface PaymentListProps {
  payments: Payment[];
  policy: PolicyOfClient;
}

export function PaymentList({ payments, policy }: PaymentListProps) {
  const client = policy.clients;
  if (payments.length === 0) return <p className="quiet">No payments recorded yet.</p>;

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Due date</th>
            <th className="amount">Amount due</th>
            <th className="amount">Amount paid</th>
            <th>Paid on</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => {
            const state = paymentState(payment);
            return (
              <tr key={payment.id}>
                <td data-label="Due date">{formatDate(payment.due_date)}</td>
                <td className="amount" data-label="Amount due">{formatRupees(payment.amount_due)}</td>
                <td className="amount" data-label="Amount paid">{formatRupees(payment.amount_paid || null)}</td>
                <td data-label="Paid on">{formatDate(payment.paid_on)}</td>
                <td data-label="Status">
                  <span className={`payment-status status-${state}`}>{state}</span>
                </td>
                <td className="actions">
                  <MarkPaidButton payment={payment} clientName={client.name} isQuiet={state !== "overdue"} />
                  {state !== "paid" && (
                    <OwnMessageButton client={client} payments={paymentsToMention(policy, [payment])} isShort />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
