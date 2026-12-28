import Link from "next/link";

export default function NotFound() {
  return (
    <div className="empty-state">
      <h1>Not found</h1>
      <p>This record does not exist. It may have been deleted, or the link may be wrong.</p>
      <Link href="/today" className="button">Go to Today</Link>
    </div>
  );
}
