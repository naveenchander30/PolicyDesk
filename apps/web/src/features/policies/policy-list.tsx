"use client";

import Link from "next/link";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { PolicyWithDetails } from "./policy.types";

export interface PolicyListProps {
  policies: PolicyWithDetails[];
  /** Set on a client's own page, where naming the client in every row would only repeat the heading. */
  clientId?: string;
}

export function PolicyList({ policies, clientId }: PolicyListProps) {
  if (policies.length === 0) {
    return (
      <div>
        <p>No policies yet.</p>
        {clientId && (
          <Link href={`/clients/${clientId}/policies/new`} className="button">
            Add Policy
          </Link>
        )}
      </div>
    );
  }

  return (
    <div>
      {clientId && (
        <div className="list-header">
          <Link href={`/clients/${clientId}/policies/new`} className="button">
            Add Policy
          </Link>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {!clientId && <th>Client</th>}
              <th>Policy #</th>
              <th>Type</th>
              <th>Premium</th>
              <th>Due Date</th>
              <th>Frequency</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {policies.map((policy) => (
              <tr key={policy.id}>
                {!clientId && (
                  <td className="long-text" data-label="Client">
                    <Link href={`/clients/${policy.clients.id}`}>{policy.clients.name}</Link>
                  </td>
                )}
                <td className="long-text" data-label="Policy #">{policy.policy_number || "—"}</td>
                <td className="long-text" data-label="Type">{policy.insurance_types.name}</td>
                <td data-label="Premium">{formatRupees(policy.premium_amount)}</td>
                <td data-label="Due Date">{formatDate(policy.due_date)}</td>
                <td data-label="Frequency">{policy.frequency || "—"}</td>
                <td data-label="Status">{policy.status}</td>
                <td className="actions">
                  <Link href={`/policies/${policy.id}`}>View</Link>
                  <Link href={`/policies/${policy.id}/edit`}>Edit</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
