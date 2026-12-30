import type { Metadata } from "next";
import { Brand } from "@/components/brand";
import { PhoneSignIn } from "@/features/auth/phone-sign-in";
import { isChallenge } from "@/lib/auth/phone";

export const metadata: Metadata = { title: "Sign in on your phone" };

/**
 * The phone app opens this page. Another app on the phone could open it as well and wait for the answer, so nothing
 * goes on until somebody agrees here.
 */
export default async function PhoneSignInPage({ searchParams }: { searchParams: Promise<{ challenge?: string | string[] }> }) {
  const { challenge } = await searchParams;

  return (
    <main className="phone-page">
      <span className="brand"><Brand /></span>
      <h1>Sign in on your phone</h1>
      {isChallenge(challenge) ? (
        <PhoneSignIn challenge={challenge} />
      ) : (
        <p className="notice">Open the PolicyDesk app and press &quot;Continue with Google&quot; there.</p>
      )}
    </main>
  );
}
