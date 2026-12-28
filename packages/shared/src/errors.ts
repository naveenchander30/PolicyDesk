export const ALREADY_PAID = "This payment was already marked as paid.";

export const SAVED_DIFFERENTLY =
  "This was already saved when you pressed the button before, with other details. Go back to see it.";

const OFFLINE = /failed to fetch|fetch failed|load failed|networkerror|network request failed/i;

// When the server is down, whatever stands in front of it answers with a web
// page. The Supabase library passes that on as raw HTML or as the text "{}".
const SERVER_DOWN = /^\s*(<|\{\}\s*$)/;

// The data API's codes for "I cannot reach the database". Its own text says that
// it is retrying, which is not true for the request that failed.
const DATABASE_DOWN = /^PGRST00\d$/;

const NOT_RESPONDING = "The server is not responding. Try again in a few minutes.";
const SESSION_ENDED = "Your session has ended. Sign in again.";

const DATABASE_MESSAGES: Record<string, string> = {
  "23503": "A linked record is missing or still in use.",
  "23514": "One of the values is not allowed. Check the amounts and dates.",
  "42501": "You do not have access to this record.",
  PGRST301: SESSION_ENDED,
  PGRST303: SESSION_ENDED
};

/** Turns any failure into a sentence an agent can act on. */
export function errorMessage(error: unknown): string {
  const { message, code } = (error ?? {}) as { message?: unknown; code?: unknown };

  if (typeof code === "string" && DATABASE_MESSAGES[code]) {
    return DATABASE_MESSAGES[code];
  }

  if (typeof code === "string" && DATABASE_DOWN.test(code)) {
    return NOT_RESPONDING;
  }

  if (typeof message !== "string" || !message) {
    return "Something went wrong. Please try again.";
  }

  if (OFFLINE.test(message)) {
    return "Could not reach the server. Check your connection and try again.";
  }

  if (SERVER_DOWN.test(message)) {
    return NOT_RESPONDING;
  }

  return message;
}
