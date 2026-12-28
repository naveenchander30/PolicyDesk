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
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b1326; color: #dae2fd; font: 16px/1.5 system-ui, sans-serif; }
      main { max-width: 26rem; padding: 24px; }
      h1 { margin: 0 0 8px; font-size: 24px; }
      p { margin: 0 0 20px; color: #c2c6d6; }
      a { display: inline-block; padding: 10px 18px; border-radius: 8px; background: #adc6ff; color: #002e6a; font-weight: 700; text-decoration: none; }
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
