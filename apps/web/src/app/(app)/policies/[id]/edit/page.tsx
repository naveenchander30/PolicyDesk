import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchInsuranceTypes } from "@/features/insurance-types/insurance-type.queries.server";
import { PolicyForm } from "@/features/policies/policy-form";
import { fetchPolicy } from "@/features/policies/policy.queries.server";

export const metadata: Metadata = { title: "Edit policy" };

export default async function EditPolicyPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [policy, insuranceTypes] = await Promise.all([fetchPolicy(id), fetchInsuranceTypes()]);
  if (!policy) notFound();

  return <PolicyForm client={policy.clients} insuranceTypes={insuranceTypes} policy={policy} />;
}
