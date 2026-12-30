import type { Metadata } from "next";
import { cookies } from "next/headers";
import { googleProblem, PHONE_LINK } from "@policydesk/shared/sign-in";
import { TEXTS } from "@policydesk/shared/texts";
import { Brand } from "@/components/brand";
import { PHONE_COOKIE } from "@/lib/auth/phone";

export const metadata: Metadata = { title: "Back to the app", referrer: "no-referrer" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Google's answer for the phone app arrives here. The app gets it only if this browser has agreed before. */
export default async function PhoneSignedInPage({ searchParams }: Props) {
  const params = new URLSearchParams(Object.entries(await searchParams).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])));
  const code = params.get("code");
  const hasAgreed = (await cookies()).has(PHONE_COOKIE);
  const problem = googleProblem(params) ?? (code && hasAgreed ? null : TEXTS.google.unfinished);

  return (
    <main className="phone-page">
      <span className="brand"><Brand /></span>
      <h1>{problem ? "Not signed in" : "Almost there"}</h1>
      <div className="phone-sign-in">
        {problem ? (
          <>
            <p role="alert">{problem}</p>
            <p>Go back to the PolicyDesk app to try again.</p>
          </>
        ) : (
          <>
            <p>Google knows who you are. Open the app to finish.</p>
            <a className="button" href={`${PHONE_LINK}?${new URLSearchParams({ code: code! })}`}>Open PolicyDesk</a>
          </>
        )}
      </div>
    </main>
  );
}
