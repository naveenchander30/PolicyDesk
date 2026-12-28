"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { SearchField } from "@/components/search-field";
import { PolicyWithDetails } from "./policy.types";

export interface PolicyListProps {
  policies: PolicyWithDetails[];
}

const PAGE_SIZE = 25;

/** The search text next to every policy, so that typing does not build it again for thousands of them. */
const searchable = (policy: PolicyWithDetails) =>
  [policy.clients.name, policy.policy_number, policy.insurance_types.name].join(" ").toLowerCase();

export function PolicyList({ policies }: PolicyListProps) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const query = useDeferredValue(search.trim().toLowerCase());

  const rows = useMemo(() => policies.map((policy) => ({ policy, text: searchable(policy) })), [policies]);
  const found = useMemo(() => rows.filter(({ text }) => text.includes(query)), [rows, query]);
  const lastPage = Math.max(0, Math.ceil(found.length / PAGE_SIZE) - 1);
  // A refresh can bring fewer policies than before.
  const current = Math.min(page, lastPage);

  if (policies.length === 0) {
    return (
      <div className="empty-state">
        <p>No policies yet. Policies are added from a client&apos;s page.</p>
        <Link href="/clients" className="button">View clients</Link>
      </div>
    );
  }

  function handleSearch(text: string) {
    setSearch(text);
    setPage(0);
  }

  return (
    <div>
      <div className="list-toolbar">
        <SearchField label="Search policies" value={search} onChange={handleSearch} />
        <span className="result-count">
          Showing {found.length} of {policies.length} policies
        </span>
      </div>

      {found.length === 0 ? (
        <div className="empty-state">
          <p>No policies match your search</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Client</th>
                <th>Policy #</th>
                <th>Type</th>
                <th className="amount">Premium</th>
                <th>Due date</th>
                <th>Frequency</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {found.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map(({ policy }) => (
                <tr key={policy.id}>
                  <td className="long-text" data-label="Client">
                    <Link href={`/clients/${policy.clients.id}`}>{policy.clients.name}</Link>
                  </td>
                  <td className="long-text" data-label="Policy #">{policy.policy_number || "—"}</td>
                  <td className="long-text" data-label="Type">{policy.insurance_types.name}</td>
                  <td className="amount" data-label="Premium">{formatRupees(policy.premium_amount)}</td>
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
      )}

      {lastPage > 0 && (
        <div className="pagination">
          <button disabled={current === 0} onClick={() => setPage(current - 1)}>‹ Prev</button>
          <span>Page {current + 1} of {lastPage + 1}</span>
          <button disabled={current === lastPage} onClick={() => setPage(current + 1)}>Next ›</button>
        </div>
      )}
    </div>
  );
}
