// npm start: your own PolicyDesk on this computer. It installs and builds what is missing first.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { begin, installIfNeeded, isFree, next, openBrowser, Stop, untilItAnswers, WEB } from "./tools.ts";

const SETTINGS = join(WEB, ".env.local");

await begin(async () => {
  const isSetUp = existsSync(SETTINGS) && /^\s*NEXT_PUBLIC_SUPABASE_URL\s*=\s*\S/m.test(readFileSync(SETTINGS, "utf8"));
  if (!isSetUp && !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    throw new Stop("PolicyDesk is not set up yet. Run: npm run setup\nTo look around with invented records first, run: npm run demo");
  }
  const port = Number(process.env.PORT ?? 3000);
  // Before anything is built, because a PolicyDesk that still runs would lose the files it needs.
  if (!(await isFree(port))) {
    throw new Stop(`Another program already uses port ${port}. If it is PolicyDesk, stop it with Ctrl+C in its window, then run this again.`);
  }
  installIfNeeded();
  // Always built again, because the code or the settings may have changed since the last time.
  console.log("Preparing PolicyDesk. This takes up to a minute.");
  const build = next(["build"], {}, "pipe");
  let said = "";
  for (const stream of [build.stdout!, build.stderr!]) stream.on("data", (text) => (said += text));
  if (await new Promise((resolve) => build.on("exit", resolve))) throw new Stop(`${said}\nPolicyDesk could not be prepared. The lines above say why.`);

  const url = `http://localhost:${port}`;
  const app = next(["start", "--hostname", "localhost", "--port", String(port)], {}, "pipe");
  app.stderr!.pipe(process.stderr);
  app.on("exit", (code) => process.exit(code ?? 0));
  // Ctrl+C reaches the web app by itself. A service manager ends only this process, and the port would stay taken.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => app.kill());
  await untilItAnswers(url, app);
  console.log(`\n  PolicyDesk is at ${url}\n  Only this computer can open it. Ctrl+C stops it.\n`);
  openBrowser(url);
});
