import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchClient } from "@/features/clients/client.queries.server";
import { fetchInsuranceTypes } from "@/features/insurance-types/insurance-type.queries.server";
import { PolicyForm } from "@/features/policies/policy-form";

export const metadata: Metadata = { title: "Add policy" };

export default async function NewPolicyPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [client, insuranceTypes] = await Promise.all([fetchClient(id), fetchInsuranceTypes()]);
  if (!client) notFound();

  return <PolicyForm client={client} insuranceTypes={insuranceTypes} />;
}
