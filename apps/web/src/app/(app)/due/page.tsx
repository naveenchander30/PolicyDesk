import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { DUE_SPANS, rangeOf, spanOf } from "@/features/payments/due-page";
import { DueResults } from "@/features/payments/due-results";
import { addressOf } from "@/lib/list-page";
import { pageNumber } from "@/lib/page-number";

export const metadata: Metadata = { title: "Due lists" };

export default async function DuePage({
  searchParams
}: {
  searchParams: Promise<Partial<Record<"span" | "overdue" | "by" | "page" | "all", string | string[]>>>;
}) {
  const params = await searchParams;
  const span = spanOf(params.span);
  const withOverdue = params.overdue === "1";
  const byPerson = params.by === "person";
  const page = pageNumber(params.page);
  const isWhole = params.all === "1";

  const hrefOf = (changes: { span?: string; overdue?: boolean; by?: string; page?: number; all?: number }) => {
    const { overdue = withOverdue, by = byPerson ? "person" : "day", ...rest } = changes;
    return addressOf("/due", { span, ...rest, overdue: overdue ? 1 : undefined, by: by === "person" ? by : undefined });
  };

  return (
    <div className="due-page">
      <div className="page-header">
        <h1>Due lists</h1>
      </div>

      <nav className="view-tabs" aria-label="Which days">
        {DUE_SPANS.map((option) => (
          <Link key={option.span} href={hrefOf({ span: option.span })} aria-current={option.span === span ? "page" : undefined}>{option.label}</Link>
        ))}
      </nav>
      <div className="due-choices">
        <nav className="view-tabs" aria-label="How to list them">
          <Link href={hrefOf({ by: "day" })} aria-current={byPerson ? undefined : "true"}>By day</Link>
          <Link href={hrefOf({ by: "person" })} aria-current={byPerson ? "true" : undefined}>By person</Link>
        </nav>
        <nav className="view-tabs" aria-label="Overdue payments">
          <Link href={hrefOf({ overdue: false })} aria-current={withOverdue ? undefined : "true"}>Only these days</Link>
          <Link href={hrefOf({ overdue: true })} aria-current={withOverdue ? "true" : undefined}>With everything overdue</Link>
        </nav>
      </div>

      <Suspense key={`${span} ${withOverdue} ${byPerson} ${page} ${isWhole}`} fallback={<Loading />}>
        <DueResults
          range={rangeOf(span)}
          withOverdue={withOverdue}
          byPerson={byPerson}
          page={page}
          isWhole={isWhole}
          hrefOf={(number) => hrefOf({ page: number })}
          wholeHref={hrefOf({ all: 1 })}
        />
      </Suspense>
    </div>
  );
}
