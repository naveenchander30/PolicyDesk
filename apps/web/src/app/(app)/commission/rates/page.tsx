import type { Metadata } from "next";
import Link from "next/link";
import { fetchInsurers, fetchRates } from "@/features/commission/commission";
import { RateList } from "@/features/commission/rate-list";
import { fetchInsuranceTypes } from "@/features/insurance-types/insurance-type.queries.server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Insurers and rates" };

export default async function CommissionRatesPage() {
  const supabase = await createServerSupabaseClient();
  const [insurers, rates, types] = await Promise.all([fetchInsurers(supabase), fetchRates(supabase), fetchInsuranceTypes()]);

  return (
    <div className="commission-page">
      <Link href="/commission" className="back-link">&larr; Back to commission</Link>
      <div className="page-header">
        <h1>Insurers and rates</h1>
        <p>PolicyDesk uses these rates when you mark a premium as paid. A policy can have a rate of its own, on its page.</p>
      </div>
      <RateList insurers={insurers} rates={rates} types={types} />
    </div>
  );
}
