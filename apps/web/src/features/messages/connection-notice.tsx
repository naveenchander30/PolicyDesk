import Link from "next/link";
import type { Connection } from "@/lib/whatsapp/connection";

/** Says at the top of the Messages screen when messages cannot go in or out. */
export function ConnectionNotice({ connection }: { connection: Connection | null }) {
  if (!connection) {
    return (
      <p className="notice" role="note">
        No WhatsApp Business number is connected, so clients&apos; messages do not arrive here.{" "}
        <Link href="/settings">Connect one in Settings</Link>. Without it you can still use &quot;Message on WhatsApp&quot; on a
        client, policy or payment, which opens your own WhatsApp.
      </p>
    );
  }
  if (!connection.problem) return null;
  return <p className="notice is-late" role="alert">{connection.problem} <Link href="/settings">Open Settings</Link></p>;
}
