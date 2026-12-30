import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { isAuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";

export const FORGOT_PAGE = "/forgot-password";
export const RESET_PAGE = "/reset-password";

/** Holds the token of the emailed link until the new password is sent. Only the server reads it. */
export const LINK_COOKIE = "policydesk-recovery";

export const LINK_SENT =
  "If there is an account with this email address, a link to choose a new password is on its way. " +
  "If nothing arrives within a few minutes, check the address and the spam folder, then try again.";
export const LINK_INVALID = "This link no longer works. It may be old or already used, or it was opened in another browser. Ask for a new one.";
export const PASSWORD_HELP = "Use at least 10 characters.";
export const PASSWORD_TOO_LONG = "This password is too long. Use at most 72 characters.";
export const PASSWORD_WEAK = "This password is too easy to guess. Use a longer one, or mix letters, digits and symbols.";
export const PASSWORD_SAME = "This is already your password. Choose a different one, or go back and sign in with it.";

/** Every request for a link is answered after this time, or the time itself would tell whether an account exists. */
export const ANSWER_AFTER_MS = 2000;

const LONGEST_RECOVERY_SECONDS = 60 * 60;

type Cookie = Parameters<SetAllCookies>[0][number];

/**
 * Asks Supabase to email a link. Supabase refuses a second request within a
 * minute, or a mail it cannot send, only when the account exists. Such an answer
 * is therefore only written to the server's log. `isDown` is the one failure that is the same
 * for every address.
 */
export async function requestRecoveryLink(email: string, origin: string, known: { name: string; value: string }[] = []) {
  const env = getSupabaseEnv();
  const cookies: Cookie[] = [];
  const supabase = createServerClient(env.url, env.anonKey, {
    cookieOptions: { secure: origin.startsWith("https:") },
    cookies: {
      // Earlier links stay usable. Nothing else in the browser concerns this request.
      getAll: () => known.filter(({ name }) => name.endsWith("-code-verifier")),
      // The library takes its cookie back when Supabase refuses. The browser must
      // not see that either.
      setAll: (changes) => void cookies.push(...changes.filter(({ value }) => value))
    }
  });

  const sending = supabase.auth
    .resetPasswordForEmail(email, { redirectTo: `${origin}/api/auth/callback` })
    .then(({ error }) => error, (error: unknown) => error)
    .then((error) => {
      if (error) console.error("No link to choose a new password was sent:", (error as Error).message);
      return error;
    });

  const [quickAnswer] = await Promise.all([
    Promise.race([sending, wait(ANSWER_AFTER_MS)]),
    wait(ANSWER_AFTER_MS)
  ]);
  // Without any answer the status is 0. An answer such as 500 can mean that a mail to
  // an existing account failed, so it is not passed on.
  return { cookies, sending, isDown: isAuthRetryableFetchError(quickAnswer) && quickAnswer.status === 0 };
}

const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));

/** What is wrong with a new password, or null. Supabase may have stricter rules of its own. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== "string" || password.length < 10) return PASSWORD_HELP;
  return new TextEncoder().encode(password).length > 72 ? PASSWORD_TOO_LONG : null;
}

/**
 * Whether the agent came in through an emailed link a short while ago. Someone who
 * merely finds a signed-in computer must not be able to change the password.
 */
export async function isRecovering(supabase: SupabaseClient, now = Date.now()): Promise<boolean> {
  const { data, error } = await supabase.auth.getClaims();
  if (isAuthRetryableFetchError(error)) throw error;
  const ways = data?.claims.amr;
  if (!Array.isArray(ways)) return false;
  return ways.some(
    (way) =>
      typeof way === "object" && ["recovery", "otp"].includes(way.method) &&
      now / 1000 - way.timestamp < LONGEST_RECOVERY_SECONDS
  );
}

/** Supabase's reason for refusing a new password, in words that help. */
export function refusedPassword(error: { code?: string }): string | null {
  if (error.code === "weak_password") return PASSWORD_WEAK;
  if (error.code === "same_password") return PASSWORD_SAME;
  return null;
}
