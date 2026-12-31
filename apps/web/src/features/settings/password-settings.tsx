"use client";

import { type FormEvent, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { PasswordField } from "@/components/field";
import { useToast } from "@/components/toast-context";
import { newPasswordError } from "@/features/auth/new-password";
import { PASSWORD_HELP, refusedPassword } from "@/lib/auth/recovery";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { stopNotificationsElsewhere } from "./this-device";

/** Changes the password of an agent who knows the current one, so that a computer left open is not enough. */
export function PasswordSettings({ email }: { email: string }) {
  const { addToast } = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; form?: string }>({});
  const [isSaving, setIsSaving] = useState(false);

  async function change(): Promise<typeof errors> {
    const { auth } = createBrowserSupabaseClient();
    const proof = await auth.signInWithPassword({ email, password: current });
    if (proof.error) {
      // The code is missing when something between the browser and Supabase hides the header with its version.
      return proof.error.code === "invalid_credentials" || proof.error.message === "Invalid login credentials"
        ? { current: "This is not your current password." }
        : { form: `Nothing was changed. ${errorMessage(proof.error)}` };
    }

    const { error } = await auth.updateUser({ password: next });
    if (error) {
      const reason = refusedPassword(error);
      return reason ? { next: reason } : { form: `The password was not confirmed as changed. ${errorMessage(error)}` };
    }

    // Whoever knew the old password may still be signed in somewhere.
    const others = await auth.signOut({ scope: "others" });
    if (!others.error) await stopNotificationsElsewhere();
    addToast(others.error ? "Password changed. Other devices may still be signed in." : "Password changed. Other devices are signed out.", "success");
    setCurrent("");
    setNext("");
    return {};
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = newPasswordError(next);
    if (!current || problem) {
      return setErrors({
        current: current ? undefined : "Enter your current password.",
        next: problem ?? undefined
      });
    }

    setErrors({});
    setIsSaving(true);
    setErrors(await change().catch((error) => ({ form: `The password was not confirmed as changed. ${errorMessage(error)}` })));
    setIsSaving(false);
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate>
      {/* Tells a password manager which account the new password belongs to. */}
      <input className="visually-hidden" type="text" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" />
      <PasswordField label="Current password" autoComplete="current-password" value={current} onChange={setCurrent} disabled={isSaving} error={errors.current} />
      <PasswordField label="New password" autoComplete="new-password" value={next} onChange={setNext} disabled={isSaving} hint={PASSWORD_HELP} error={errors.next} />
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="form-actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving..." : "Change password"}</button>
      </div>
    </form>
  );
}
