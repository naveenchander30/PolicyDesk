import type { Metadata } from "next";
import { InsuranceTypeList } from "@/features/insurance-types/insurance-type-list";
import { fetchInsuranceTypes } from "@/features/insurance-types/insurance-type.queries.server";

export const metadata: Metadata = { title: "Insurance types" };

export default async function InsuranceTypesPage() {
  const types = await fetchInsuranceTypes();

  return (
    <div>
      <h1>Insurance types</h1>
      <InsuranceTypeList types={types} />
    </div>
  );
}
