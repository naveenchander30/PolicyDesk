import type { Metadata } from "next";
import { InsuranceTypeForm } from "@/features/insurance-types/insurance-type-form";

export const metadata: Metadata = { title: "Add insurance type" };

export default function NewInsuranceTypePage() {
  return <InsuranceTypeForm />;
}
