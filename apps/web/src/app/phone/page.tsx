import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { connectLink } from "@policydesk/shared/connect";
import { Brand } from "@/components/brand";
import { isThisComputer, ownOrigin } from "@/lib/origin";
import { qrCode } from "@/lib/qr-code";

export const metadata: Metadata = { title: "On your phone" };

const PROJECT = "https://github.com/naveenchander30/PolicyDesk";

/** Open to everyone, so that nobody has to sign in on the phone's browser before the app. It shows only its own address. */
export default async function PhonePage() {
  const address = ownOrigin(await headers());

  return (
    <main className="phone-page">
      <Link className="brand" href="/today">
        <Brand />
      </Link>
      <h1>PolicyDesk on your phone</h1>
      {isThisComputer(new URL(address).host) ? (
        <p className="notice">
          A phone cannot reach {address}, because that address works on this computer only.{" "}
          <a href={`${PROJECT}/blob/main/docs/online.md`}>Put PolicyDesk online</a> first, then open this page there.
        </p>
      ) : (
        <Code address={`${address}/phone`} />
      )}
      <ol className="phone-steps">
        <li>
          <h2>Install the Android app</h2>
          <p>Download the file ending in .apk and open it. Android asks once whether your browser may install apps.</p>
          <a className="button" href={`${PROJECT}/releases/latest`}>Get the Android app</a>
        </li>
        <li>
          <h2>Connect it</h2>
          <p>
            <span className="on-phone">Come back to this page and press the button. </span>
            <span className="on-computer">Open this page on the phone and press &quot;Open in PolicyDesk&quot;, or type the address into the app: </span>
            <strong>{address}</strong>
          </p>
          <a className="button on-phone" href={connectLink(address)}>Open in PolicyDesk</a>
        </li>
        <li>
          <h2>Sign in</h2>
          <p>Use the email and password you use here.</p>
        </li>
      </ol>
      <p className="phone-other">
        On an iPhone, open <strong>{address}</strong> in Safari, tap Share, then Add to Home Screen.
      </p>
    </main>
  );
}

function Code({ address }: { address: string }) {
  const rows = qrCode(address);
  if (!rows) return null;
  // Scanners need four empty squares around the code.
  const size = rows.length + 8;
  const squares = rows.flatMap((row, y) => row.flatMap((isDark, x) => (isDark ? `M${x + 4} ${y + 4}h1v1h-1z` : []))).join("");

  return (
    <figure className="phone-code on-computer">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR code of ${address}`} shapeRendering="crispEdges">
        <path d={squares} />
      </svg>
      <figcaption>Point the phone&apos;s camera at the code. It opens this page on the phone.</figcaption>
    </figure>
  );
}
