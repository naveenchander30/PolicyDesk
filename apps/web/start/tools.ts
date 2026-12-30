// What `npm run demo` and `npm start` share. Everything here works before anything is installed.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "../../..");
export const WEB = join(ROOT, "apps/web");

/** Something that stops the start, in words for the person in front of it. */
export class Stop extends Error {}

/** Runs the work, and shows a problem of the person's own without the lines that only a developer can read. */
export async function begin(work: () => Promise<void>) {
  try {
    await work();
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    console.error(`\n${error.message}`);
    process.exit(1);
  }
}

const json = (path: string) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);

/** Whether the versions of package-lock.json are there, however they got there. */
function isInstalled(): boolean {
  const { packages } = json(join(ROOT, "package-lock.json"));
  return ["apps/web", "supabase"].every((workspace) => {
    const { dependencies, devDependencies } = packages[workspace];
    return Object.keys({ ...dependencies, ...devDependencies }).every((name) => {
      const path = [`${workspace}/node_modules/${name}`, `node_modules/${name}`].find((one) => packages[one])!;
      const { link, version } = packages[path];
      return link ? existsSync(join(ROOT, path)) : json(join(ROOT, path, "package.json"))?.version === version;
    });
  });
}

/** Installs what the web app needs, the first time and after an update. The phone app's many packages are left out. */
export function installIfNeeded() {
  if (isInstalled()) return;
  console.log("Installing what PolicyDesk needs. This takes a minute or two, only the first time and after an update.");
  const parts = ["policydesk-web", "@policydesk/shared", "@policydesk/database"].flatMap((name) => ["--workspace", name]);
  const words = ["ci", ...parts, "--no-audit", "--no-fund", "--loglevel=error"];
  // npm says where it is itself. On Windows "npm" alone cannot be started from here.
  const npm = process.env.npm_execpath;
  const { status } = npm
    ? spawnSync(process.execPath, [npm, ...words], { cwd: ROOT, stdio: "inherit" })
    : spawnSync("npm", words, { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
  if (status !== 0) throw new Stop("The installation did not finish. Check your internet connection and run the same command again.");
}

const canListen = (port: number, host: string) =>
  new Promise<boolean>((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, host, () => server.close(() => resolve(true)));
  });

/** Whether no other program uses a port. "localhost" can be ::1, and then a program at 127.0.0.1 does not show there. */
export const isFree = async (port: number) => (await canListen(port, "localhost")) && (await canListen(port, "127.0.0.1"));

/** The first of so many ports in a row that no other program uses. */
export async function freePorts(from: number, count: number): Promise<number> {
  for (let first = from; first < from + 1000; first += 10) {
    const free = await Promise.all(Array.from({ length: count }, (_, i) => isFree(first + i)));
    if (free.every(Boolean)) return first;
  }
  throw new Stop(`Other programs use every port from ${from} on. Close some of them and try again.`);
}

/** Runs a command of Next.js in the web app. */
export function next(words: string[], env: Record<string, string> = {}, stdio: "inherit" | "pipe" = "inherit") {
  const program = [join(ROOT, "node_modules"), join(WEB, "node_modules")].map((path) => join(path, "next/dist/bin/next")).find(existsSync)!;
  return spawn(process.execPath, [program, ...words], { cwd: WEB, env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", ...env }, stdio: ["ignore", stdio, stdio] });
}

/** Waits until the web app answers, and stops when it ended before. */
export async function untilItAnswers(url: string, app: ReturnType<typeof next>) {
  for (;;) {
    if (app.exitCode !== null) throw new Stop("The web app did not start. The lines above say why.");
    const isUp = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(60_000) }).then((answer) => answer.status < 500, () => false);
    if (isUp) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

/** Opens a page in the usual browser, if this computer has one. */
export function openBrowser(url: string) {
  if (process.argv.includes("--no-open") || process.env.CI) return;
  const [command, ...words] = { darwin: ["open", url], win32: ["cmd", "/c", "start", "", url] }[process.platform as string] ?? ["xdg-open", url];
  spawn(command, words, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}
