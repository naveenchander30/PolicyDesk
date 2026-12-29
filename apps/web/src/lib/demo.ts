/** The account of `npm run demo`, which starts the app with this setting. Null everywhere else. */
export function demoAccount(): { email: string; password: string } | null {
  const [email, password] = process.env.POLICYDESK_DEMO?.split(" ") ?? [];
  return email && password ? { email, password } : null;
}
