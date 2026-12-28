"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { PasswordField } from "@/components/field";
import { answerOf } from "@/lib/api";
import { FORGOT_PAGE, PASSWORD_HELP } from "@/lib/auth/recovery";
import { newPasswordError } from "./new-password";

type Changed = { email: string; signedIn: boolean; othersSignedOut: boolean };

/** The page behind the emailed link. */
export function NewPasswordForm() {
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<{ status: number; error: string } | null>(null);
  const [changed, setChanged] = useState<Partial<Changed> | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = newPasswordError(password);
    if (problem) return setFailure({ status: 400, error: problem });

    setFailure(null);
    setIsSaving(true);
    const { status, answer, error } = await answerOf<Changed>("/api/auth/password", "POST", { password });
    setIsSaving(false);
    if (error) setFailure({ status, error });
    else setChanged(answer);
  }

  if (changed) {
    return (
      <div className="auth-form">
        <h1>Password changed</h1>
        <p role="status">
          The password for {changed.email} is changed.
          {changed.othersSignedOut === false && " Other devices may still be signed in."}
        </p>
        {/* A full load, so that nothing of an earlier session stays in the page. */}
        {changed.signedIn === false
          ? <a className="button" href="/login">Log in with your new password</a>
          : <a className="button" href="/today">Go to Today</a>}
      </div>
    );
  }

  return (
    <form className="auth-form" method="post" onSubmit={handleSubmit} noValidate>
      <h1>Choose a new password</h1>
      <p>You use it from now on, on every device.</p>
      {failure && failure.status !== 400 && (
        <p className="field-error" role="alert">
          {failure.error} {failure.status === 410 && <Link href={FORGOT_PAGE}>Send a new link</Link>}
        </p>
      )}
      <PasswordField
        label="New password"
        autoComplete="new-password"
        hint={PASSWORD_HELP}
        error={failure?.status === 400 ? failure.error : null}
        value={password}
        onChange={setPassword}
        disabled={isSaving}
      />
      <button type="submit" className="button" disabled={isSaving}>{isSaving ? "Saving..." : "Save password"}</button>
    </form>
  );
}
