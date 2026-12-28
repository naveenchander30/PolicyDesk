import { errorMessage } from "@policydesk/shared/errors";
import { PASSWORD_HELP, passwordProblem } from "@/lib/auth/recovery";

/** Sends a form to one of our own routes. Without any answer the status is 0 and `error` says why. */
export async function post<Answer>(path: string, body: unknown): Promise<{ status: number; answer: Partial<Answer> & { error?: string } }> {
  try {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const answer = await response.json().catch(() => ({}));
    return { status: response.status, answer: response.ok ? answer : { ...answer, error: answer.error ?? errorMessage(null) } };
  } catch (error) {
    return { status: 0, answer: { error: errorMessage(error) } as Partial<Answer> & { error: string } };
  }
}

/** What is wrong with a new password, for a field whose hint already says how long it must be. */
export function newPasswordError(password: string): string | null {
  const problem = passwordProblem(password);
  return problem === PASSWORD_HELP ? "This password is too short." : problem;
}
