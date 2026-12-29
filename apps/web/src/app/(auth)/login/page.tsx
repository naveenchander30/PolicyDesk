import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { AuthForm } from "@/features/auth/auth-form";
import { demoAccount } from "@/lib/demo";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AuthForm account={demoAccount()} />
    </Suspense>
  );
}
