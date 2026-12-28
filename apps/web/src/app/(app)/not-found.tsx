import Link from "next/link";
import { OpenRing } from "@/components/open-ring";

export default function NotFound() {
  return (
    <div className="empty-state problem">
      <OpenRing />
      <h1>Not found</h1>
      <p>This record does not exist. It may have been deleted, or the link may be wrong.</p>
      <Link href="/today" className="button">Go to Today</Link>
    </div>
  );
}
