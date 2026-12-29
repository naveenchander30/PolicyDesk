// A throwaway Supabase project in Docker, made of Supabase's own servers: Postgres with its extensions, sign-in,
// data API and Storage, and a mailbox that catches every mail. For the optional check `npm run test:real`, and for trying
// the setup command. Everything listens on this computer only, and is gone after stop().

import { execFile, spawn } from "node:child_process";
import { createHmac, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { createServer, request as forward } from "node:http";
import { promisify } from "node:util";

const IMAGES = {
  db: "supabase/postgres:17.12.0.013",
  auth: "supabase/gotrue:v2.200.0",
  rest: "postgrest/postgrest:v16.8",
  storage: "supabase/storage-api:v1.112.51",
  mail: "axllent/mailpit:v1.35.1"
};
const run = promisify(execFile);
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Fixed, so that the web app can be built before the backend runs. They open nothing but this throwaway project. */
export const PUBLIC_KEY = "sb_publishable_of_the_throwaway_project";
export const SECRET_KEY = "sb_secret_of_the_throwaway_project";

export type Backend = Awaited<ReturnType<typeof startBackend>>;

/**
 * Uses `port` for the project and the next four for its servers. `siteUrl` is the address of the web app.
 * `recoveryMail` is the text of the mail for a forgotten password; without it Supabase's own is sent.
 */
export async function startBackend({ port, siteUrl, recoveryMail }: { port: number; siteUrl: string; recoveryMail?: string }) {
  const name = `policydesk-check-${port}`;
  const url = `http://127.0.0.1:${port}`;
  const ports = { auth: port + 1, rest: port + 2, storage: port + 3, mail: port + 4 };
  const password = randomBytes(18).toString("hex");
  const secret = randomBytes(32).toString("hex");

  // New projects sign with a key pair, so the servers get the public half and the apps can check a token themselves.
  const { privateKey, publicKey: verifying } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const facts = { kid: "check", alg: "ES256", use: "sig" };
  const jwks = JSON.stringify({
    keys: [
      { ...verifying.export({ format: "jwk" }), ...facts, key_ops: ["verify"] },
      { kty: "oct", kid: "shared", alg: "HS256", k: Buffer.from(secret).toString("base64url") }
    ]
  });
  const signingKeys = JSON.stringify([{ ...privateKey.export({ format: "jwk" }), ...facts, key_ops: ["sign", "verify"] }]);
  const tokenOf = (role: string) => {
    const content = `${encode({ alg: "ES256", typ: "JWT", kid: "check" })}.${encode({ role, iss: "supabase", exp: Math.floor(Date.now() / 1000) + 86_400 })}`;
    return `${content}.${sign("sha256", Buffer.from(content), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  };
  // The keys are no tokens. Supabase's gateway puts the token of their role in front of the servers.
  const tokens: Record<string, string> = { [PUBLIC_KEY]: tokenOf("anon"), [SECRET_KEY]: tokenOf("service_role") };
  const sharedToken = (role: string) => {
    const content = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ role, exp: Math.floor(Date.now() / 1000) + 86_400 })}`;
    return `${content}.${createHmac("sha256", secret).update(content).digest("base64url")}`;
  };

  const docker = async (...args: string[]) => (await run("docker", args, { maxBuffer: 64 << 20 })).stdout.trim();
  const start = (part: keyof typeof IMAGES, settings: Record<string, string>, published: number | null, inside: number) =>
    docker(
      "run", "-d", "--name", `${name}-${part}`, "--network", name, "--network-alias", part,
      ...(published ? ["-p", `127.0.0.1:${published}:${inside}`] : []),
      ...Object.entries(settings).flatMap(([key, value]) => ["-e", `${key}=${value}`]),
      IMAGES[part]
    );

  /** Runs SQL like the SQL Editor: as "postgres", which is no superuser here. Answers with the rows as JSON when there are any. */
  function sql(text: string, { as = "postgres", database = "postgres" } = {}): Promise<string> {
    return new Promise((resolve, reject) => {
      const psql = spawn("docker", ["exec", "-i", "-e", `PGPASSWORD=${password}`, `${name}-db`, "psql", "-h", "127.0.0.1", "-U", as, "-d", database, "-XqAt", "-v", "ON_ERROR_STOP=1"]);
      let out = "";
      let problem = "";
      psql.stdout.on("data", (part) => (out += part));
      psql.stderr.on("data", (part) => (problem += part));
      psql.on("close", (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(problem.trim()))));
      psql.stdin.end(text);
    });
  }

  async function until(what: string, isReady: () => Promise<unknown>) {
    let problem: unknown;
    for (let i = 0; i < 240; i++) {
      try {
        if (await isReady()) return;
      } catch (error) {
        problem = error;
      }
      await new Promise((resume) => setTimeout(resume, 500));
    }
    throw new Error(`${what} did not start. ${problem}`);
  }
  const answers = (address: string) => async () => (await fetch(address)).ok;

  const gateway = createServer((request, response) => {
    const { pathname } = new URL(request.url!, url);
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": request.headers["access-control-request-headers"] ?? "*",
      "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS",
      "access-control-expose-headers": "content-range"
    };
    const refuse = (status: number, message: string) => {
      response.writeHead(status, { ...cors, "content-type": "application/json" });
      response.end(JSON.stringify({ message }));
    };
    if (request.method === "OPTIONS") return response.writeHead(204, cors).end();
    const part = (["auth", "rest", "storage"] as const).find((one) => pathname.startsWith(`/${one}/v1/`));
    if (!part) return refuse(404, "no route");

    const key = String(request.headers.apikey ?? "");
    // An emailed link, a signed address and the public half of the signing key are opened without a key.
    const isOpen = /^\/auth\/v1\/(verify|\.well-known\/)|^\/storage\/v1\/object\/sign\/.*[?&]token=/.test(request.url!) && request.method === "GET";
    if (!isOpen && !tokens[key]) return refuse(401, "Invalid API key");

    const headers = { ...request.headers, host: `127.0.0.1:${port}` };
    delete headers.connection;
    const bearer = headers.authorization?.replace("Bearer ", "");
    if (tokens[key] && (!bearer || tokens[bearer])) headers.authorization = `Bearer ${tokens[bearer ?? key]}`;
    const upstream = forward({ host: "127.0.0.1", port: ports[part], method: request.method, path: request.url!.slice(part.length + 4), headers }, (reply) => {
      const kept = Object.fromEntries(Object.entries(reply.headers).filter(([header]) => !header.startsWith("access-control")));
      response.writeHead(reply.statusCode!, { ...kept, ...cors });
      reply.pipe(response);
    });
    upstream.on("error", () => (response.headersSent ? response.destroy() : refuse(502, "No answer")));
    request.on("aborted", () => upstream.destroy());
    request.pipe(upstream);
  });

  async function remove() {
    const parts = Object.keys(IMAGES).map((part) => `${name}-${part}`);
    await docker("rm", "-f", "-v", ...parts).catch(() => {});
    await docker("network", "rm", name).catch(() => {});
  }
  async function stop() {
    gateway.closeAllConnections();
    gateway.close();
    await remove();
  }

  try {
    // A run that was killed could not clean up after itself.
    await remove();
    await docker("network", "create", name);
    await start("db", { POSTGRES_PASSWORD: password, JWT_SECRET: secret }, null, 5432);
    await until("Postgres", async () => (await sql("select 1 from pg_roles where rolname = 'supabase_storage_admin'", { as: "supabase_admin" })) === "1");
    for (const role of ["authenticator", "supabase_auth_admin", "supabase_storage_admin"]) {
      await sql(`alter role ${role} with login password '${password}'`, { as: "supabase_admin" });
    }
    const database = (role: string) => `postgres://${role}:${password}@db:5432/postgres`;
    await start("mail", {}, ports.mail, 8025);
    if (recoveryMail) {
      // The sign-in server fetches the text of a mail from an address, so the mailbox hands it out inside the network.
      const page = `HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: ${Buffer.byteLength(recoveryMail)}\r\nConnection: close\r\n\r\n${recoveryMail}`;
      const file = Buffer.from(page).toString("base64");
      await docker("exec", "-d", `${name}-mail`, "sh", "-c", `echo ${file} | base64 -d > /tmp/page; while true; do nc -l -p 8080 < /tmp/page; done`);
    }
    await start("auth", {
      GOTRUE_API_HOST: "0.0.0.0", GOTRUE_API_PORT: "9999", API_EXTERNAL_URL: `${url}/auth/v1`,
      GOTRUE_DB_DRIVER: "postgres", DATABASE_URL: `${database("supabase_auth_admin")}?sslmode=disable`,
      GOTRUE_SITE_URL: siteUrl, GOTRUE_URI_ALLOW_LIST: `${siteUrl}/api/auth/callback`, GOTRUE_DISABLE_SIGNUP: "true",
      GOTRUE_JWT_ADMIN_ROLES: "service_role", GOTRUE_JWT_AUD: "authenticated", GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated",
      GOTRUE_JWT_EXP: "3600", GOTRUE_JWT_SECRET: secret, GOTRUE_JWT_KEYS: signingKeys,
      GOTRUE_EXTERNAL_EMAIL_ENABLED: "true", GOTRUE_MAILER_URLPATHS_RECOVERY: "/auth/v1/verify", GOTRUE_MAILER_AUTOCONFIRM: "true", GOTRUE_SMTP_MAX_FREQUENCY: "1s", GOTRUE_RATE_LIMIT_EMAIL_SENT: "1000",
      GOTRUE_SMTP_HOST: "mail", GOTRUE_SMTP_PORT: "1025", GOTRUE_SMTP_ADMIN_EMAIL: "policydesk@example.test", GOTRUE_SMTP_SENDER_NAME: "PolicyDesk",
      ...(recoveryMail && { GOTRUE_MAILER_TEMPLATES_RECOVERY: "http://mail:8080/" })
    }, ports.auth, 9999);
    await start("rest", {
      PGRST_DB_URI: database("authenticator"), PGRST_DB_SCHEMAS: "public", PGRST_DB_ANON_ROLE: "anon",
      PGRST_DB_MAX_ROWS: "1000", PGRST_JWT_SECRET: jwks, PGRST_DB_CHANNEL_ENABLED: "true"
    }, ports.rest, 3000);
    await start("storage", {
      ANON_KEY: sharedToken("anon"), SERVICE_KEY: sharedToken("service_role"), AUTH_JWT_SECRET: secret, PGRST_JWT_SECRET: secret, JWT_JWKS: jwks,
      DATABASE_URL: database("supabase_storage_admin"), POSTGREST_URL: "http://rest:3000", STORAGE_PUBLIC_URL: url,
      FILE_SIZE_LIMIT: "52428800", STORAGE_BACKEND: "file", FILE_STORAGE_BACKEND_PATH: "/var/lib/storage",
      TENANT_ID: "check", REGION: "local", GLOBAL_S3_BUCKET: "check", ENABLE_IMAGE_TRANSFORMATION: "false"
    }, ports.storage, 5000);
    await new Promise<void>((resolve) => gateway.listen(port, "127.0.0.1", resolve));
    await until("The sign-in server", answers(`http://127.0.0.1:${ports.auth}/health`));
    await until("The data API", answers(`http://127.0.0.1:${ports.rest}/`));
    await until("Storage", answers(`http://127.0.0.1:${ports.storage}/status`));
    await sql("grant usage on schema auth to postgres; grant select, references on auth.users to postgres", { as: "supabase_admin" });
  } catch (error) {
    await stop();
    throw error;
  }

  return { url, mailUrl: `http://127.0.0.1:${ports.mail}`, sql, docker, name, stop };
}
