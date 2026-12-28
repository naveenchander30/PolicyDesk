import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { ClientList } from "@/features/clients/client-list";
import { oneText } from "@/lib/list-page";
import { pageNumber } from "@/lib/page-number";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({
  searchParams
}: {
  searchParams: Promise<Record<"find" | "q" | "sort" | "page", string | string[] | undefined>>;
}) {
  const { find, q, sort, page } = await searchParams;

  return (
    <div>
      <div className="page-header">
        <h1>Clients</h1>
      </div>
      {/* Without a key, so that the search field stays in place while the next list is on its way. */}
      <Suspense fallback={<Loading />}>
        <ClientList
          query={oneText(q)}
          sort={sort === "name" || sort === "newest" ? sort : "due"}
          page={pageNumber(page)}
          startsWithSearch={find !== undefined}
        />
      </Suspense>
    </div>
  );
}
