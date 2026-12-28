import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";

export const metadata: Metadata = { title: "Not found" };

/** For addresses that no page has. Records that are missing have their own page, inside the app. */
export default function NotFound() {
  return (
    <main className="public-page stage">
      <p className="brand">
        <Brand />
      </p>
      <div>
        <h1>There is no page at this address.</h1>
        <p>The link may be wrong or out of date.</p>
        <Link href="/today" className="button">Go to Today</Link>
      </div>
      <p>PolicyDesk</p>
    </main>
  );
}
