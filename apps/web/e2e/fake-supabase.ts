import { type KeyObject, generateKeyPairSync, sign, verify } from "node:crypto";
import { createServer } from "node:http";
import { startStandIn } from "../demo/whatsapp";
import { createDataApi } from "../../../supabase/tests/data-api";
import { MIGRATIONS, startPostgres } from "../../../supabase/tests/project";

// A stand-in for a Supabase project. Signing in and checking tokens work like
// the real thing. The data is in a real Postgres with the real tables and access
// rules, and starts with a few fixed rows. There is no Storage.

/** The app is at this port, the stand-ins for Supabase and WhatsApp at the next two. */
export const FIRST_PORT = Number(process.env.E2E_PORT ?? 3130);
const PORT = FIRST_PORT + 1;
const KEY_ID = "test-key";
const REFRESH_TOKEN = "refresh";
const RENEWALS_PATH = "/renewals";

export const SUPABASE_URL = `http://localhost:${PORT}`;
export const WHATSAPP_URL = `http://localhost:${FIRST_PORT + 2}`;
export const PUBLIC_KEY = "public-key-of-the-stand-in";
export const AGENT = { id: "a0000000-0000-4000-8000-000000000001", email: "agent@example.test", password: "right-password" };
/** Starts without any records, and shares none with the other tests. */
export const NEW_AGENT = { id: "a0000000-0000-4000-8000-000000000002", email: "new@example.test", password: "another-password" };
const AGENTS = [AGENT, NEW_AGENT];

const created_at = "2026-05-26T10:00:00+00:00";

export const CLIENT = {
  id: "c0000000-0000-4000-8000-000000000001",
  name: "Asha Venkataraghavan",
  phone: "+91 98765 43210",
  email: "asha.venkataraghavan@mail.example.test",
  notes: "Prefers a call after 6 in the evening.",
  created_at
};
export const INSURANCE_TYPE = { id: "10000000-0000-4000-8000-000000000001", name: "Two-wheeler, comprehensive", created_at };
export const POLICY = {
  id: "b0000000-0000-4000-8000-000000000001",
  client_id: CLIENT.id,
  insurance_type_id: INSURANCE_TYPE.id,
  policy_number: "OG-27-1901-1802-00012345",
  signed_on: "2026-05-26",
  expires_on: "2027-05-25",
  premium_amount: 150000,
  due_date: "2020-01-01",
  frequency: "yearly",
  status: "active",
  created_at
};
const PAYMENTS = [
  { due_date: "2020-01-01", amount_paid: 0, paid_on: null, status: "pending" },
  { due_date: "2099-01-01", amount_paid: 0, paid_on: null, status: "pending" },
  { due_date: "2019-01-01", amount_paid: 150000, paid_on: "2019-01-01", status: "paid" }
].map((payment, i) => ({
  id: `d0000000-0000-4000-8000-00000000000${i}`,
  policy_id: POLICY.id,
  amount_due: 150000,
  created_at,
  ...payment
}));

async function startDatabase() {
  const project = await startPostgres();
  await project.createProject({ open: false });
  await project.db.query("insert into auth.users (id, email) values ($1, $2)", [AGENT.id, AGENT.email]);
  for (const file of MIGRATIONS.slice(1)) await project.runInSqlEditor(file);
  await project.db.query("insert into auth.users (id, email) values ($1, $2)", [NEW_AGENT.id, NEW_AGENT.email]);

  const asAgent = project.requestsAs("authenticated", AGENT.id);
  for (const [table, rows] of Object.entries({
    clients: [CLIENT], insurance_types: [INSURANCE_TYPE], policies: [POLICY], payments: PAYMENTS
  })) {
    for (const row of rows) {
      const columns = Object.keys(row).join(", ");
      await asAgent(`insert into ${table} (${columns}) select ${columns} from jsonb_populate_record(null::${table}, $1)`, [row]);
    }
  }
  return { db: project.db, api: createDataApi(project) };
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function createToken(claims: object, privateKey: KeyObject) {
  const content = `${encode({ alg: "ES256", typ: "JWT", kid: KEY_ID })}.${encode(claims)}`;
  const signature = sign("sha256", Buffer.from(content), { key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${content}.${signature.toString("base64url")}`;
}

function isGenuine(token: string, publicKey: KeyObject) {
  const [header, claims, signature] = token.split(".");
  return verify(
    "sha256",
    Buffer.from(`${header}.${claims}`),
    { key: publicKey, dsaEncoding: "ieee-p1363" },
    Buffer.from(signature ?? "", "base64url")
  );
}

/** Makes the stand-in stop or start answering when a session has to be renewed. Signing in keeps working. */
export async function answerRenewals(answered: boolean) {
  await fetch(SUPABASE_URL + RENEWALS_PATH, { method: "POST", body: JSON.stringify({ answered }) });
}

/** Playwright calls this before the tests, and the function it returns afterwards. */
export default async function startFakeSupabase() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  let renewalsAnswered = true;
  const { db, api } = await startDatabase();
  const whatsApp = await startStandIn(FIRST_PORT + 2, { delayMs: 200, isNew: true });
  const userOf = ({ id, email }: { id: string; email: string }) => ({ id, aud: "authenticated", role: "authenticated", email, created_at });
  const refreshTokenOf = ({ id }: { id: string }) => (id === AGENT.id ? REFRESH_TOKEN : `${REFRESH_TOKEN}-${id}`);

  const server = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url!, SUPABASE_URL);
    let body = "";
    for await (const chunk of request) body += chunk;

    function answer(status: number, content?: unknown, headers = {}) {
      response.writeHead(status, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": request.headers["access-control-request-headers"] ?? "*",
        "Access-Control-Allow-Methods": "*",
        "Content-Type": "application/json",
        ...headers
      });
      response.end(content === undefined ? undefined : JSON.stringify(content));
    }

    if (request.method === "OPTIONS") return answer(204);

    if (pathname === "/auth/v1/.well-known/jwks.json") {
      return answer(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: KEY_ID, alg: "ES256", use: "sig" }] });
    }

    if (pathname === RENEWALS_PATH) {
      renewalsAnswered = JSON.parse(body).answered;
      return answer(204);
    }

    if (pathname === "/auth/v1/token") {
      const { email, password, refresh_token } = JSON.parse(body);
      const isRenewal = searchParams.get("grant_type") === "refresh_token";
      const agent = AGENTS.find((one) => (isRenewal ? refresh_token === refreshTokenOf(one) : email === one.email && password === one.password));
      if (isRenewal && !renewalsAnswered) return; // The request stays open, as when a server is stuck.
      if (!agent) {
        if (isRenewal) {
          return answer(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
        }
        return answer(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
      }
      const expires_in = 3600;
      const expires_at = Math.floor(Date.now() / 1000) + expires_in;
      const access_token = createToken({ sub: agent.id, role: "authenticated", exp: expires_at }, privateKey);
      return answer(200, { access_token, token_type: "bearer", expires_in, expires_at, refresh_token: refreshTokenOf(agent), user: userOf(agent) });
    }

    const token = request.headers.authorization?.replace("Bearer ", "") ?? "";
    const isVisitor = token === PUBLIC_KEY;
    if (!isVisitor && !isGenuine(token, publicKey)) return answer(401, { message: "Not a token of this project" });

    const agent = isVisitor ? null : AGENTS.find(({ id }) => id === JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub)!;
    if (agent && pathname === "/auth/v1/user") return answer(200, userOf(agent));
    if (agent && pathname === "/auth/v1/logout") return answer(204);
    if (!pathname.startsWith("/rest/v1/")) return answer(404, { message: "Not part of the stand-in" });

    const reply = await api.handle(
      new Request(new URL(request.url!, SUPABASE_URL), {
        method: request.method,
        headers: request.headers as Record<string, string>,
        body: body || undefined
      }),
      agent ? { role: "authenticated", id: agent.id } : { role: "anon" }
    );
    response.writeHead(reply.status, {
      ...Object.fromEntries(reply.headers),
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Content-Range"
    });
    response.end(request.method === "HEAD" ? undefined : await reply.text());
  });

  await new Promise<void>((resolve) => server.listen(PORT, "localhost", resolve));
  return async () => {
    server.close();
    await whatsApp.stop();
    await db.close();
  };
}
