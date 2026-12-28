"use client";

import Link from "next/link";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { PolicyWithDetails } from "./policy.types";

export interface PolicyListProps {
  policies: PolicyWithDetails[];
}

export function PolicyList({ policies }: PolicyListProps) {
  if (policies.length === 0) {
    return <p>No policies yet. Policies are added from a client&apos;s page.</p>;
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Client</th>
            <th>Policy #</th>
            <th>Type</th>
            <th>Premium</th>
            <th>Due date</th>
            <th>Frequency</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {policies.map((policy) => (
            <tr key={policy.id}>
              <td className="long-text" data-label="Client">
                <Link href={`/clients/${policy.clients.id}`}>{policy.clients.name}</Link>
              </td>
              <td className="long-text" data-label="Policy #">{policy.policy_number || "—"}</td>
              <td className="long-text" data-label="Type">{policy.insurance_types.name}</td>
              <td data-label="Premium">{formatRupees(policy.premium_amount)}</td>
              <td data-label="Due date">{formatDate(policy.due_date)}</td>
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
  );
}
