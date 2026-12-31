/** Next.js calls this once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startMorningNotices } = await import("@/lib/notifications/morning");
  startMorningNotices();
}
