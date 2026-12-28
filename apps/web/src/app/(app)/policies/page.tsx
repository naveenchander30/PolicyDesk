import type { Metadata } from "next";
import { fetchAllPolicies } from "@/features/policies/policy.queries.server";
import { PolicyList } from "@/features/policies/policy-list";

export const metadata: Metadata = { title: "Policies" };

export default async function PoliciesPage() {
  const policies = await fetchAllPolicies();

  return (
    <div>
      <div className="page-header">
        <h1>Policies</h1>
      </div>
      <PolicyList policies={policies} />
    </div>
  );
}
