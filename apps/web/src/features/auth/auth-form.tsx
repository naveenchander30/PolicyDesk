"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { getAuthErrors, safeRedirectPath } from "@/lib/auth/auth";
import { FORGOT_PAGE } from "@/lib/auth/recovery";
import { errorMessage } from "@policydesk/shared/errors";
import { googleProblem, type SignInWays, USUAL_WAYS } from "@policydesk/shared/sign-in";

type ValidationErrors = {
  email?: string;
  password?: string;
  submit?: string;
};

type TouchedFields = {
  email: boolean;
  password: boolean;
};

type Props = {
  /** Filled in already, in the demo. */
  account?: { email: string; password: string } | null;
  ways?: SignInWays;
};

export function AuthForm({ account = null, ways = USUAL_WAYS }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(account?.email ?? "");
  const [password, setPassword] = useState(account?.password ?? "");
  const [errors, setErrors] = useState<ValidationErrors>({ submit: (searchParams && googleProblem(new URLSearchParams(searchParams.toString()))) ?? undefined });
  const [touched, setTouched] = useState<TouchedFields>({ email: false, password: false });
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  function handleBlur(field: "email" | "password") {
    setTouched((prev) => ({ ...prev, [field]: true }));
    if (field === "email" && !email.trim()) {
      setErrors((prev) => ({ ...prev, email: "Email is required." }));
    } else if (field === "password" && !password) {
      setErrors((prev) => ({ ...prev, password: "Password is required." }));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    setErrors({});
    setTouched({ email: true, password: true });

    const validationErrors = getAuthErrors(email, password);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setIsLoading(false);
      return;
    }

    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });

      if (error) {
        setErrors({ submit: errorMessage(error) });
        return;
      }

      setIsSuccess(true);
      setTimeout(() => {
        router.push(safeRedirectPath(searchParams?.get("redirect")));
        router.refresh();
      }, 600);
    } catch (error) {
      console.error("Sign-in failed:", error);
      setErrors({ submit: errorMessage(error) });
    } finally {
      setIsLoading(false);
    }
  }

  const emailError = touched.email && errors.email;
  const passwordError = touched.password && errors.password;

  const redirect = searchParams?.get("redirect");
  const google = (
    <a className={ways.password ? "button button-secondary" : "button"} href={`/api/auth/google${redirect ? `?${new URLSearchParams({ redirect })}` : ""}`}>
      Continue with Google
    </a>
  );

  if (!ways.password) {
    return (
      <div className="auth-form">
        <h1>Log in</h1>
        <p>Your clients, their policies and what is due.</p>
        {errors.submit && <p className="field-error" role="alert">{errors.submit}</p>}
        {google}
        <p className="auth-switch">Only Google accounts that were added to PolicyDesk get in.</p>
      </div>
    );
  }

  return (
    <form className="auth-form" method="post" onSubmit={handleSubmit} noValidate>
      <div>
        <h1>Log in</h1>
        <p>Your clients, their policies and what is due.</p>
      </div>

      {errors.submit && <p className="field-error" role="alert">{errors.submit}</p>}

      <label>
        <span>Email</span>
        <input
          autoComplete="email"
          inputMode="email"
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          onBlur={() => handleBlur("email")}
          type="email"
          value={email}
          disabled={isLoading}
          aria-invalid={!!emailError}
          aria-describedby={emailError ? "email-error" : undefined}
        />
      </label>
      {emailError ? <p id="email-error" className="field-error">{emailError}</p> : null}

      <label>
        <span>Password</span>
        <input
          autoComplete="current-password"
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          onBlur={() => handleBlur("password")}
          type="password"
          value={password}
          disabled={isLoading}
          aria-invalid={!!passwordError}
          aria-describedby={passwordError ? "password-error" : undefined}
        />
      </label>
      {passwordError ? <p id="password-error" className="field-error">{passwordError}</p> : null}

      <button type="submit" disabled={isLoading} className="button">
        {isLoading ? "Logging in..." : isSuccess ? "Logged in" : "Log in"}
      </button>
      {ways.google && google}

      <div className="auth-switch">
        <p><Link href={FORGOT_PAGE}>Forgot your password?</Link></p>
        <p>No account yet? Whoever set up PolicyDesk for you can add one.</p>
      </div>
    </form>
  );
}
