// npm run demo: PolicyDesk with invented records, on this computer only. Nothing has to be set up, nothing is sent, and
// the records are gone when it stops.

import { randomBytes } from "node:crypto";
import { begin, freePorts, installIfNeeded, next, openBrowser, untilItAnswers } from "../start/tools.ts";

const DEMO_AGENT = { email: "demo@example.test", password: "demo-password" };

await begin(async () => {
  installIfNeeded();
  // These need what was just installed.
  const { startClientBook, addChats } = await import("./start.ts");

  const port = await freePorts(Number(process.env.PORT ?? 3000), 3);
  const url = `http://localhost:${port}`;
  console.log("Starting the demo...");
  process.env.POLICYDESK_SECRET_KEY = randomBytes(32).toString("base64");
  const servers = await startClientBook({ port: port + 1, agent: DEMO_AGENT });
  // It is said here in full, so that nothing from .env.local reaches the demo.
  const app = next(["dev", "--hostname", "localhost", "--port", String(port)], {
    ...servers.settings, POLICYDESK_BUILD_DIR: ".next-demo", POLICYDESK_DEMO: `${DEMO_AGENT.email} ${DEMO_AGENT.password}`, SITE_URL: url
  }, "pipe");
  // The usual lines name the settings of a developer. Only problems are worth reading here.
  app.stderr!.pipe(process.stderr);

  let isStopping = false;
  async function stop() {
    if (isStopping) return;
    isStopping = true;
    app.kill();
    await servers.stop();
    console.log("\nThe demo has ended, and its records are gone.");
    process.exit(0);
  }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, stop);
  app.on("exit", () => {
    if (isStopping) return;
    console.error("The web app has stopped.");
    process.exit(1);
  });

  await untilItAnswers(`${url}/login`, app);
  await addChats(servers, url, DEMO_AGENT);
  console.log(`
  PolicyDesk is at   ${url}
  Press "Log in". Email and password are filled in.

  To write to the agent as a client: ${servers.settings.WHATSAPP_DEMO_URL}

  Ctrl+C ends the demo and deletes its records.
`);
  openBrowser(url + "/login");
});
