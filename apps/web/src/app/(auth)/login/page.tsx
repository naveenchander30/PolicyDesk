import type { Metadata } from "next";
import { Suspense } from "react";
import { readSignInWays } from "@policydesk/shared/sign-in";
import { Loading } from "@/components/loading";
import { AuthForm } from "@/features/auth/auth-form";
import { demoAccount } from "@/lib/demo";
import { getSupabaseEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage() {
  const ways = await readSignInWays(getSupabaseEnv(), { signal: AbortSignal.timeout(3000), cache: "no-store" });
  return (
    <Suspense fallback={<Loading />}>
      <AuthForm account={demoAccount()} ways={ways ?? undefined} />
    </Suspense>
  );
}
