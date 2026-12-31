import { errorMessage } from "@policydesk/shared/errors";
import { project, supabase } from "./supabase";

const LONGEST_WAIT_MS = 30_000;

/** A request to the web app that got no clear answer. It may have worked. */
export class NoAnswer extends Error {}

/** The address of the web app. It is missing in an app that was built for one project. */
export const webAddress = () => project.address;

/** What tells the web app who asks. */
export async function signedIn(): Promise<{ Authorization: string }> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error(error ? errorMessage(error) : "Your session has ended. Sign in again.");
  return { Authorization: `Bearer ${data.session.access_token}` };
}

/**
 * Asks the web app, which alone can talk to WhatsApp. Everything else goes straight to the database. Throws an error that
 * can be shown as it is.
 */
export async function askServer<T = void>(path: string, method: "GET" | "POST" | "DELETE", body?: object, limit = LONGEST_WAIT_MS): Promise<T> {
  const address = webAddress();
  if (!address) throw new Error("This app does not know the address of the PolicyDesk website.");
  const headers = { ...(await signedIn()), "Content-Type": "application/json" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limit);
  try {
    let response: Response;
    let answer: (T & { error?: string }) | null;
    try {
      response = await fetch(address + path, { method, headers, body: body && JSON.stringify(body), credentials: "omit", signal: controller.signal });
      if (response.status === 204) return undefined as T;
      answer = await response.json().catch(() => null);
    } catch {
      throw new NoAnswer("The connection was lost.");
    }
    if (!answer) throw new NoAnswer("The server did not answer.");
    if (!response.ok) throw new Error(answer.error ?? "Something went wrong. Please try again.");
    return answer;
  } finally {
    clearTimeout(timer);
  }
}
