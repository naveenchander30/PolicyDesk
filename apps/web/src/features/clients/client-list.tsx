"use client";

import Link from "next/link";
import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { formatDate } from "@policydesk/shared/dates";
import { Client } from "./client.types";

type SortKey = "name" | "created_at";
type SortDir = "asc" | "desc";

interface ClientListProps {
  clients: Client[];
  /** Puts the cursor into the search box, for agents who came here to find someone. */
  startsWithSearch?: boolean;
}

const PAGE_SIZE = 10;

const digitsOf = (text: string) => text.replace(/\D/g, "");

function matches(client: Client, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (client.name.toLowerCase().includes(query) || client.email?.toLowerCase().includes(query)) return true;

  // One number can be written as "98765 43210", "+91 9876543210" or "098765-43210", so only digits are compared, and
  // only the last ten of them: a country code or a leading 0 may be missing on either side.
  const digits = /[^\d\s()+.-]/.test(query) ? "" : digitsOf(query).slice(-10);
  return digits !== "" && digitsOf(client.phone).includes(digits);
}

export function ClientList({ clients, startsWithSearch }: ClientListProps) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [page, setPage] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(debounceRef.current);
  }, [search]);

  useEffect(() => {
    if (startsWithSearch) searchRef.current?.focus();
  }, [startsWithSearch]);

  const toggleSort = useCallback((key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
    setPage(0);
  }, [sortKey]);

  const filtered = useMemo(() => {
    const result = clients.filter((c) => matches(c, debouncedSearch));
    // With a fixed language the server and the browser sort alike.
    result.sort((a, b) => (a[sortKey] || "").localeCompare(b[sortKey] || "", "en-IN"));
    return sortDir === "asc" ? result : result.reverse();
  }, [clients, debouncedSearch, sortKey, sortDir]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  function sortableHeader(key: SortKey, label: string) {
    const isSorted = sortKey === key;
    return (
      <th aria-sort={isSorted ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
        <button onClick={() => toggleSort(key)}>
          {label}
          <span aria-hidden="true">{isSorted ? (sortDir === "asc" ? " ▲" : " ▼") : ""}</span>
        </button>
      </th>
    );
  }

  return (
    <div>
      <div className="list-toolbar">
        <div className="search-wrapper">
          <input
            ref={searchRef}
            type="search"
            placeholder="Search clients..."
            aria-label="Search clients"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            className="search-input"
          />
          {search && (
            <button
              className="search-clear"
              aria-label="Clear search"
              onClick={() => { setSearch(""); setPage(0); }}
            >
              &times;
            </button>
          )}
        </div>
        <span className="result-count">
          Showing {filtered.length} of {clients.length} clients
        </span>
        <Link href="/clients/new" className="button">Add client</Link>
      </div>

      {paged.length === 0 ? (
        <div className="empty-state">
          <p>{debouncedSearch ? "No clients match your search" : "No clients yet"}</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {sortableHeader("name", "Name")}
                  <th>Contact</th>
                  {sortableHeader("created_at", "Created")}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((client) => (
                  <tr key={client.id}>
                    <td className="long-text" data-label="Name">
                      <Link href={`/clients/${client.id}`}>{client.name}</Link>
                    </td>
                    <td className="long-text" data-label="Contact">
                      <div>{client.phone}</div>
                      {client.email && <div>{client.email}</div>}
                    </td>
                    <td data-label="Created">{formatDate(client.created_at)}</td>
                    <td className="actions">
                      <Link href={`/clients/${client.id}`}>View</Link>
                      <Link href={`/clients/${client.id}/edit`}>Edit</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="pagination">
              <button disabled={page === 0} onClick={() => setPage(page - 1)}>‹ Prev</button>
              <span>Page {page + 1} of {totalPages}</span>
              <button disabled={page >= totalPages - 1} onClick={() => setPage(page + 1)}>Next ›</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
