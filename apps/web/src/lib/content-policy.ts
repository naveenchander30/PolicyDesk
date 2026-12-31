import { getSupabaseEnv } from "@/lib/env";

/**
 * What a page may load and where it may send something. Text from a client or an
 * imported file that got into a page as code would not run, and could not send
 * records anywhere but to this site and its Supabase project.
 */
export function contentSecurityPolicy(nonce: string, isDevelopment = process.env.NODE_ENV === "development"): string {
  const supabase = new URL(getSupabaseEnv().url).origin;
  return [
    "default-src 'self'",
    // React needs eval while developing, never in a finished build.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    // The charts place their parts with style attributes, which cannot carry a nonce.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${supabase}${isDevelopment ? " ws:" : ""}`,
    // Shows notifications.
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join("; ");
}
