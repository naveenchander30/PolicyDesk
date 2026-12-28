const LONGEST_WAIT_MS = 18_000;

/**
 * Runs `work` for a limited time. A phone waits for a reply without any limit, and renewing an expired
 * session without a connection takes the library minutes. When the time is up, or when `controller` is
 * aborted earlier, this fails like a lost connection and the signal ends the requests of `work`: one that
 * is still waiting for the session is then never sent.
 */
export async function withinLimit<T>(
  work: (signal: AbortSignal) => Promise<T>,
  controller = new AbortController(),
  limit = LONGEST_WAIT_MS,
): Promise<T> {
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(), limit);
  const ended = new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("Network request failed")));
  });

  try {
    return await Promise.race([work(signal), ended]);
  } finally {
    clearTimeout(timer);
  }
}
