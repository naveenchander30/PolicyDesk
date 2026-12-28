import type { Metadata } from "next";
import { InsuranceTypeList } from "@/features/insurance-types/insurance-type-list";
import { fetchInsuranceTypes } from "@/features/insurance-types/insurance-type.queries.server";

export const metadata: Metadata = { title: "Insurance types" };

export default async function InsuranceTypesPage() {
  const types = await fetchInsuranceTypes();

  return (
    <div>
      <div className="page-header">
        <h1>Insurance types</h1>
        <p>Each type has its own pattern. Every policy of that type is drawn with it.</p>
      </div>
      <InsuranceTypeList types={types} />
    </div>
  );
}
