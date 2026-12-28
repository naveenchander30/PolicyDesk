import { errorMessage } from "@policydesk/shared/errors";

/** A request to our own server that got no clear answer. It may have worked. */
export class NoAnswer extends Error {}

/** Asks one of our own API routes. Throws an error that can be shown as it is. */
export async function askServer<T = void>(path: string, method: "GET" | "POST" | "PATCH" | "DELETE", body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      // Opening WhatsApp can close this page. The request has to survive that.
      keepalive: true
    });
  } catch {
    throw new NoAnswer("The connection was lost.");
  }
  if (response.status === 204) return undefined as T;
  const answer = await response.json().catch(() => null);
  if (!answer) throw new NoAnswer("The server did not answer.");
  if (!response.ok) throw new Error(answer.error ?? "Something went wrong. Please try again.");
  return answer;
}

/**
 * Asks one of our own API routes, for screens that do something different for each kind of refusal. It never throws:
 * without any answer the status is 0, and `error` always has a text when something went wrong.
 */
export async function answerOf<T>(path: string, method: "GET" | "POST" | "DELETE", body?: object | FormData): Promise<{ status: number; answer: Partial<T>; error?: string }> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      ...(body instanceof FormData
        ? { body }
        : body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    });
  } catch (error) {
    return { status: 0, answer: {}, error: errorMessage(error) };
  }
  const answer = await response.json().catch(() => null);
  if (response.ok) return { status: response.status, answer: answer ?? {} };
  // A server that is down answers with a web page, not with a reason.
  const unknown = "The server is not responding. Try again in a few minutes.";
  return { status: response.status, answer: answer ?? {}, error: answer?.error ?? unknown };
}
