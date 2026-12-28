"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { SearchField } from "@/components/search-field";

type ListSearchProps = {
  label: string;
  /** Puts the cursor into the search box, for agents who came here to find someone. */
  startsWithSearch?: boolean;
};

const WAIT_MS = 250;

/** A search whose text is part of the address, so that the server looks and the browser's Back button works. */
export function ListSearch({ label, startsWithSearch }: ListSearchProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [text, setText] = useState(params.get("q") ?? "");
  const [isSearching, startSearch] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (startsWithSearch) field.current?.focus();
    return () => clearTimeout(timer.current);
  }, [startsWithSearch]);

  function handleChange(next: string) {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const query = new URLSearchParams(params);
      ["find", "page", "q"].forEach((name) => query.delete(name));
      if (next.trim()) query.set("q", next.trim());
      // A later search takes over from one that is still on its way.
      startSearch(() => router.replace(query.size > 0 ? `${pathname}?${query}` : pathname, { scroll: false }));
    }, WAIT_MS);
  }

  return (
    <div className="list-search" aria-busy={isSearching}>
      <SearchField ref={field} label={label} value={text} onChange={handleChange} />
    </div>
  );
}
