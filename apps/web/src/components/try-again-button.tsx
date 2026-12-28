"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Loads the page again without losing what is on it. */
export function TryAgainButton() {
  const router = useRouter();
  const [isLoading, start] = useTransition();
  return (
    <button className="quiet-button" onClick={() => start(() => router.refresh())} disabled={isLoading}>
      {isLoading ? "Trying..." : "Try again"}
    </button>
  );
}
