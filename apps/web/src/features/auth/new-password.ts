import { PASSWORD_HELP, passwordProblem } from "@/lib/auth/recovery";

/** What is wrong with a new password, for a field whose hint already says how long it must be. */
export function newPasswordError(password: string): string | null {
  const problem = passwordProblem(password);
  return problem === PASSWORD_HELP ? "This password is too short." : problem;
}
