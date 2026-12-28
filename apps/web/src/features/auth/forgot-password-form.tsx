"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Field } from "@/components/field";
import { answerOf } from "@/lib/api";
import { validateEmail } from "@/lib/auth/auth";
import { LINK_INVALID } from "@/lib/auth/recovery";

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
    const { answer, error } = await answerOf<{ message: string }>("/api/auth/forgot-password", "POST", { email: email.trim() });
    setIsSending(false);
    if (error) setError(error);
    else setSent(answer.message ?? null);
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
