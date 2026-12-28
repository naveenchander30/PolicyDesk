"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { OpenRing } from "@/components/open-ring";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const router = useRouter();
  const [isRetrying, startRetrying] = useTransition();

  function handleRetry() {
    startRetrying(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <div className="empty-state problem">
      <OpenRing />
      <h1>This page could not be loaded</h1>
      <p role="alert">Your records are safe, but PolicyDesk could not read them. Check your connection and try again.</p>
      <div className="form-actions">
        <button onClick={handleRetry} disabled={isRetrying}>
          {isRetrying ? "Trying again..." : "Try again"}
        </button>
        {/* A full page load, so that it also works when Today itself is what failed. */}
        <a href="/today" className="button button-secondary">Go to Today</a>
      </div>
    </div>
  );
}
