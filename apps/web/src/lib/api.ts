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
