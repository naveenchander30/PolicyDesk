"use client";

import Link from "next/link";
import { Rosette } from "@/components/rosette";
import { InsuranceType } from "./insurance-type.types";

// Shows only the pattern of a type, so it has the most bands a small drawing can have, and a closed ring.
const SAMPLE = { years: 5, ring: "paid", daysLate: 0 } as const;

export interface InsuranceTypeListProps {
  types: InsuranceType[];
}

export function InsuranceTypeList({ types }: InsuranceTypeListProps) {
  if (types.length === 0) {
    return (
      <div className="empty-state">
        <p>No insurance types yet. Add your first category.</p>
        <Link href="/insurance-types/new" className="button">
          Add insurance type
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="page-header with-action">
        <p>Each type has its own pattern. Every policy of that type is drawn with it.</p>
        <Link href="/insurance-types/new" className="button">Add insurance type</Link>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {types.map((type) => (
              <tr key={type.id}>
                <td className="long-text" data-label="Name">
                  <span className="type-name">
                    <Rosette facts={SAMPLE} typeName={type.name} size={54} />
                    {type.name}
                  </span>
                </td>
                <td className="actions">
                  <Link href={`/insurance-types/${type.id}/edit`}>Edit</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
