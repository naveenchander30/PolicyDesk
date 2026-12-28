import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { dayInIndia } from "@policydesk/shared/dates";
import { Loading } from "@/components/loading";
import { PolicyList } from "@/features/policies/policy-list";
import { RenewalList } from "@/features/policies/renewal-list";
import { fetchOpenRenewals } from "@/features/policies/renewals";
import { oneText } from "@/lib/list-page";
import { pageNumber } from "@/lib/page-number";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Policies" };

export default async function PoliciesPage({
  searchParams
}: {
  searchParams: Promise<Record<"view" | "q" | "page", string | string[] | undefined>>;
}) {
  const { view, q, page } = await searchParams;
  const isEnding = view === "ending";

  return (
    <div>
      <div className="page-header">
        <h1>Policies</h1>
      </div>
      <nav className="view-tabs" aria-label="Policy views">
        <Link href="/policies" aria-current={isEnding ? undefined : "page"}>All</Link>
        <Link href="/policies?view=ending" aria-current={isEnding ? "page" : undefined}>Ending soon</Link>
      </nav>
      <Suspense key={String(isEnding)} fallback={<Loading />}>
        {isEnding ? <Renewals /> : <PolicyList query={oneText(q)} page={pageNumber(page)} />}
      </Suspense>
    </div>
  );
}

async function Renewals() {
  const today = dayInIndia();
  return <RenewalList renewals={await fetchOpenRenewals(await createServerSupabaseClient(), { today })} today={today} />;
}
