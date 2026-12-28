import { notFound } from "next/navigation";
import { InsuranceTypeForm } from "@/features/insurance-types/insurance-type-form";
import { fetchInsuranceType } from "@/features/insurance-types/insurance-type.queries.server";

export default async function EditInsuranceTypePage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const type = await fetchInsuranceType(id);
  if (!type) notFound();

  return <InsuranceTypeForm type={type} />;
}
