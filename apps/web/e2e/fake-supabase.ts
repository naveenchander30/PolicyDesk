import { type KeyObject, generateKeyPairSync, sign, verify } from "node:crypto";
import { createServer } from "node:http";

// A stand-in for a Supabase project. Signing in and checking tokens work like
// the real thing. The data never changes: every table has a few fixed rows, and
// filters and sorting are ignored.

const PORT = 3131;
const KEY_ID = "test-key";
const REFRESH_TOKEN = "refresh";
const RENEWALS_PATH = "/renewals";

export const SUPABASE_URL = `http://localhost:${PORT}`;
export const PUBLIC_KEY = "public-key-of-the-stand-in";
export const AGENT = { id: "a0000000-0000-4000-8000-000000000001", email: "agent@example.test", password: "right-password" };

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

// Rows carry the records they are linked to, so that joined queries find them.
const policyWithLinks = { ...POLICY, clients: CLIENT, insurance_types: INSURANCE_TYPE };
const TABLES: Record<string, object[]> = {
  clients: [CLIENT],
  insurance_types: [INSURANCE_TYPE],
  policies: [{ ...policyWithLinks, payments: PAYMENTS }],
  payments: PAYMENTS.map((payment) => ({ ...payment, policies: policyWithLinks, reminder_logs: [] })),
  reminder_logs: []
};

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
  const user = { id: AGENT.id, aud: "authenticated", role: "authenticated", email: AGENT.email, created_at };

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
      if (searchParams.get("grant_type") === "refresh_token") {
        if (!renewalsAnswered) return; // The request stays open, as when a server is stuck.
        if (refresh_token !== REFRESH_TOKEN) {
          return answer(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
        }
      } else if (email !== AGENT.email || password !== AGENT.password) {
        return answer(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
      }
      const expires_in = 3600;
      const expires_at = Math.floor(Date.now() / 1000) + expires_in;
      const access_token = createToken({ sub: AGENT.id, role: "authenticated", exp: expires_at }, privateKey);
      return answer(200, { access_token, token_type: "bearer", expires_in, expires_at, refresh_token: REFRESH_TOKEN, user });
    }

    // Everything below is only for someone who signed in.
    const token = request.headers.authorization?.replace("Bearer ", "") ?? "";
    if (!isGenuine(token, publicKey)) return answer(401, { message: "Not a token of this project" });

    if (pathname === "/auth/v1/user") return answer(200, user);
    if (pathname === "/auth/v1/logout") return answer(204);

    const rows = TABLES[pathname.replace("/rest/v1/", "")];
    if (!rows || !["GET", "HEAD"].includes(request.method!)) return answer(404, { message: "Not part of the stand-in" });

    const start = Number(searchParams.get("offset") ?? 0);
    const page = rows.slice(start, start + Number(searchParams.get("limit") ?? 1000));
    const wantsOneRow = request.headers.accept?.includes("vnd.pgrst.object");
    return answer(200, wantsOneRow ? page[0] : page, {
      "Access-Control-Expose-Headers": "Content-Range",
      "Content-Range": `${page.length ? `${start}-${start + page.length - 1}` : "*"}/${rows.length}`
    });
  });

  await new Promise<void>((resolve) => server.listen(PORT, "localhost", resolve));
  return () => server.close();
}
