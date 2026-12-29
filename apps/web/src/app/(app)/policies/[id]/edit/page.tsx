import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchInsurers } from "@/features/commission/commission";
import { fetchInsuranceTypes } from "@/features/insurance-types/insurance-type.queries.server";
import { PolicyForm } from "@/features/policies/policy-form";
import { fetchPolicy } from "@/features/policies/policy.queries.server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit policy" };

export default async function EditPolicyPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ payments?: string | string[] }>;
}) {
  const { id } = await params;
  const [policy, insuranceTypes, insurers] = await Promise.all([fetchPolicy(id), fetchInsuranceTypes(), fetchInsurers(await createServerSupabaseClient())]);
  if (!policy) notFound();

  return <PolicyForm client={policy.clients} insuranceTypes={insuranceTypes} insurers={insurers} policy={policy} startsAutomatic={(await searchParams).payments === "create"} />;
}
