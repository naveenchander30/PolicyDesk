import Link from "next/link";

type PagerProps = {
  page: number;
  lastPage: number;
  hrefOf: (page: number) => string;
  /** Which list this belongs to, where a page has several. */
  label?: string;
};

/** "Prev" and "Next" as links, for lists whose page is part of the address. */
export function Pager({ page, lastPage, hrefOf, label = "Pages" }: PagerProps) {
  if (lastPage <= 1) return null;
  return (
    <nav className="pagination" aria-label={label}>
      {page > 1 ? <Link href={hrefOf(page - 1)}>‹ Prev</Link> : <a aria-disabled="true">‹ Prev</a>}
      <span>Page {page} of {lastPage}</span>
      {page < lastPage ? <Link href={hrefOf(page + 1)}>Next ›</Link> : <a aria-disabled="true">Next ›</a>}
    </nav>
  );
}
