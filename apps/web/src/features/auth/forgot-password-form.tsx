"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Field } from "@/components/field";
import { validateEmail } from "@/lib/auth/auth";
import { LINK_INVALID } from "@/lib/auth/recovery";
import { post } from "./auth-requests";

/** Asks for the emailed link. Whatever comes back never says whether the account exists. */
export function ForgotPasswordForm({ isLinkInvalid }: { isLinkInvalid: boolean }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!validateEmail(email)) return setError("Enter the email address of your account.");

    setError(null);
    setIsSending(true);
    const { status, answer } = await post<{ message: string }>("/api/auth/forgot-password", { email: email.trim() });
    setIsSending(false);
    if (status === 200) setSent(answer.message ?? null);
    else setError(answer.error ?? null);
  }

  return (
    <form className="auth-form" method="post" onSubmit={handleSubmit} noValidate>
      <h1>{sent ? "Check your email" : "Forgot your password?"}</h1>
      <div role="status">{sent && <p>{sent}</p>}</div>
      {!sent && (
        <>
          <p>We email you a link to choose a new one.</p>
          {isLinkInvalid && <p className="notice is-late">{LINK_INVALID}</p>}
          <Field label="Email" error={error}>
            {(ids) => (
              <input
                {...ids}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={isSending}
              />
            )}
          </Field>
          <button type="submit" className="button" disabled={isSending}>{isSending ? "Sending..." : "Send link"}</button>
        </>
      )}
      <p className="auth-switch"><Link href="/login">Back to log in</Link></p>
    </form>
  );
}
