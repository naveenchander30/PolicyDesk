import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";

export const metadata: Metadata = { title: "Forgot your password?" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  return <ForgotPasswordForm isLinkInvalid={(await searchParams).problem === "link"} />;
}
