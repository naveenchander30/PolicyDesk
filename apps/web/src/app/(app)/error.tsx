"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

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
    <div className="empty-state">
      <h1>This page could not be loaded</h1>
      <p role="alert">Your records are safe, but PolicyDesk could not read them. Check your connection and try again.</p>
      <div className="form-actions">
        <button onClick={handleRetry} disabled={isRetrying}>
          {isRetrying ? "Trying again..." : "Try again"}
        </button>
        {/* A full page load, so that it also works when the dashboard itself is what failed. */}
        <a href="/dashboard" className="button-secondary">Go to the dashboard</a>
      </div>
    </div>
  );
}
