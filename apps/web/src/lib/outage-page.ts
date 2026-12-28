import { THEME_CSS } from "@/lib/theme";

// Sent by proxy.ts in place of a private page while Supabase does not answer.
// It stands on its own, because a normal page would be cached and sent with a
// success status. The empty link address loads the requested page once more.
export const OUTAGE_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Could not reach the server - PolicyDesk</title>
    <style>
      ${THEME_CSS}
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--ground); color: var(--text); font: 16px/1.5 system-ui, sans-serif; }
      main { max-width: 26rem; padding: 24px; }
      h1 { margin: 0 0 8px; font-size: 28px; letter-spacing: -0.03em; line-height: 1.1; }
      p { margin: 0 0 20px; color: var(--dim); }
      a { display: inline-block; padding: 11px 18px; background: var(--text); color: var(--ground); font-weight: 700; text-decoration: none; }
    </style>
  </head>
  <body>
    <main>
      <h1>Could not reach the server</h1>
      <p>You are still signed in. Check your connection, then try again.</p>
      <a href="">Try again</a>
    </main>
  </body>
</html>`;
