import Link from "next/link";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { OwnMessageButton } from "@/features/messages/own-message-button";
import { paymentsToMention } from "@/lib/messages/own-message";
import { MarkPaidButton } from "./mark-paid-button";
import { paymentState } from "@policydesk/shared/payment-status";
import { fetchPaymentPage } from "./payment.queries.server";
import { PaymentView } from "./payment.types";

const EMPTY_TEXT: Record<PaymentView, string> = {
  unpaid: "No payments are waiting to be paid.",
  overdue: "No payments are overdue.",
  paid: "No payments have been marked as paid yet."
};

export async function PaymentResults({ view, page: requestedPage }: { view: PaymentView; page: number }) {
  const { payments, total, first, page, lastPage } = await fetchPaymentPage(view, requestedPage);

  if (total === 0) {
    return (
      <div className="empty-state">
        <p>{EMPTY_TEXT[view]} Payments are added from a policy&apos;s page.</p>
        <Link href="/policies" className="button">View Policies</Link>
      </div>
    );
  }

  const pageHref = (number: number) => `/payments?view=${view}&page=${number}`;

  return (
    <>
      <p className="result-count">
        Showing {first}-{first + payments.length - 1} of {total}
      </p>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Client</th>
              <th>Policy</th>
              <th>Due Date</th>
              <th>Amount</th>
              <th>Status</th>
              <th>{view === "paid" ? "Paid On" : "Actions"}</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => {
              const { clients: client, ...policy } = payment.policies;
              const state = paymentState(payment);
              return (
                <tr key={payment.id}>
                  <td className="long-text" data-label="Client">
                    <Link href={`/clients/${client.id}`}>{client.name}</Link>
                  </td>
                  <td className="long-text" data-label="Policy">
                    <Link href={`/policies/${policy.id}`}>
                      {policy.insurance_types.name} {policy.policy_number}
                    </Link>
                  </td>
                  <td data-label="Due Date">{formatDate(payment.due_date)}</td>
                  <td data-label="Amount">{formatRupees(payment.amount_due)}</td>
                  <td data-label="Status">
                    <span className={`payment-status status-${state}`}>{state}</span>
                  </td>
                  {view === "paid" ? (
                    <td data-label="Paid On">{formatDate(payment.paid_on)}</td>
                  ) : (
                    <td className="actions">
                      <MarkPaidButton payment={payment} clientName={client.name} isQuiet={state !== "overdue"} />
                      <OwnMessageButton client={client} payments={paymentsToMention(policy, [payment])} />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {lastPage > 1 && (
        <div className="pagination">
          {page > 1 ? <Link href={pageHref(page - 1)}>‹ Prev</Link> : <a aria-disabled="true">‹ Prev</a>}
          <span>Page {page} of {lastPage}</span>
          {page < lastPage ? <Link href={pageHref(page + 1)}>Next ›</Link> : <a aria-disabled="true">Next ›</a>}
        </div>
      )}
    </>
  );
}
