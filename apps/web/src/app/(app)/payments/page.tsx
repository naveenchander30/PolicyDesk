import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { PaymentResults } from "@/features/payments/payment-results";
import { PaymentView } from "@/features/payments/payment.types";
import { pageNumber } from "@/lib/page-number";

const VIEWS: { view: PaymentView; label: string }[] = [
  { view: "unpaid", label: "Unpaid" },
  { view: "overdue", label: "Overdue" },
  { view: "paid", label: "Paid" }
];

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage({
  searchParams
}: {
  searchParams: Promise<{ view?: string | string[]; page?: string | string[] }>;
}) {
  const params = await searchParams;
  const { view } = VIEWS.find((v) => v.view === params.view) ?? VIEWS[0];
  const page = pageNumber(params.page);

  return (
    <div>
      <div className="page-header">
        <h1>Payments</h1>
      </div>

      <nav className="view-tabs" aria-label="Payment views">
        {VIEWS.map((v) => (
          <Link key={v.view} href={`/payments?view=${v.view}`} aria-current={v.view === view ? "page" : undefined}>
            {v.label}
          </Link>
        ))}
      </nav>

      {/* With a new key, another view or page shows "Loading..." instead of leaving the old rows on screen. */}
      <Suspense key={`${view} ${page}`} fallback={<Loading />}>
        <PaymentResults view={view} page={page} />
      </Suspense>
    </div>
  );
}
