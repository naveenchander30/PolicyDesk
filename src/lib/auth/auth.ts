const HOME = "/dashboard";

export function validateEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
}

export function getAuthErrors(email: string, password: string): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!email.trim()) {
    errors.email = 'Email is required.';
  } else if (!validateEmail(email)) {
    errors.email = 'Invalid email format.';
  }

  // Length rules belong where a password is chosen. Here they would lock out
  // anyone whose existing password is shorter.
  if (!password) {
    errors.password = 'Password is required.';
  }

  return errors;
}

/**
 * Where to go after signing in. Only pages of this app are accepted, so a
 * crafted link cannot send someone to another site.
 */
export function safeRedirectPath(target: string | null | undefined): string {
  if (!target?.startsWith("/")) return HOME;

  const base = "http://app.invalid";
  try {
    const url = new URL(target, base);
    const path = url.pathname + url.search + url.hash;
    // "/.//evil.example" stays on our origin but turns into "//evil.example",
    // which the browser would open as another site.
    return url.origin === base && !path.startsWith("//") ? path : HOME;
  } catch {
    return HOME;
  }
}
