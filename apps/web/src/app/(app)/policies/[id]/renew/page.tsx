import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchInsurers } from "@/features/commission/commission";
import { fetchInsuranceTypes } from "@/features/insurance-types/insurance-type.queries.server";
import { PolicyForm } from "@/features/policies/policy-form";
import { fetchFollower, fetchPolicy } from "@/features/policies/policy.queries.server";
import { renewalOf } from "@/features/policies/renewals";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Renew policy" };

export default async function RenewPolicyPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [policy, insuranceTypes, insurers, follower] = await Promise.all([
    fetchPolicy(id),
    fetchInsuranceTypes(),
    fetchInsurers(await createServerSupabaseClient()),
    fetchFollower(id)
  ]);
  if (!policy) notFound();
  if (follower) {
    return (
      <>
        <h1>Renew policy</h1>
        <p className="notice">
          {policy.policy_number || "This policy"} was renewed already.{" "}
          <Link href={`/policies/${follower.id}`}>See {follower.policy_number || "the policy that follows"}</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <p className="notice">
        This adds a new policy after {policy.policy_number || "the old one"}, which stays as it is.{" "}
        <Link href={`/policies/${id}/edit`}>Same policy, new end date?</Link>
      </p>
      <PolicyForm
        client={policy.clients}
        insuranceTypes={insuranceTypes}
        insurers={insurers}
        start={{ ...renewalOf(policy), insurer_id: policy.insurer_id, vehicle_number: policy.vehicle_number }}
      />
    </>
  );
}
