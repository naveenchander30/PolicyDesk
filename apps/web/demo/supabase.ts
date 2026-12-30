// A stand-in for a Supabase project, for the demo and the browser tests. Signing in and checking tokens work like the
// real thing, the data is in a real Postgres with the real tables and access rules, and files are kept in memory.

import { createHash, type KeyObject, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createDataApi } from "../../../supabase/tests/data-api.ts";
import type { startPostgres } from "../../../supabase/tests/project.ts";

const KEY_ID = "key-of-the-stand-in";
const RENEWALS_PATH = "/renewals";
const GOOGLE_PATH = "/google";
const SECONDS = 3600;

export const PUBLIC_KEY = "public-key-of-the-stand-in";

export type Account = { id: string; email: string; password: string };

type Options = {
  port: number;
  /** A database with every migration and these accounts. */
  project: Awaited<ReturnType<typeof startPostgres>>;
  accounts: Account[];
  /** Gets the link to choose a new password, because no mail is sent. */
  onRecovery?: (link: string) => void;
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
export async function answerRenewals(url: string, answered: boolean) {
  await fetch(url + RENEWALS_PATH, { method: "POST", body: JSON.stringify({ answered }) });
}

/** Switches Google on, and says which account the next visitor chooses there. */
export async function chooseGoogleAccount(url: string, account: string) {
  await fetch(url + GOOGLE_PATH, { method: "POST", body: JSON.stringify({ google: true, account }) });
}

/** Starts the stand-in on this computer only. */
export async function startSupabase({ port, project, accounts, onRecovery }: Options) {
  // By number: looking up a name can fail when the computer is very busy.
  const url = `http://127.0.0.1:${port}`;
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const api = createDataApi(project);
  const people = accounts.map((account) => ({ ...account, refreshToken: randomBytes(12).toString("hex") }));
  const recoveries = new Map<string, Account>();
  let renewalsAnswered = true;
  const ways = { password: true, google: false, account: "" };
  const googleAccounts = new Map<string, string[]>();
  const googleOf = (id: string) => googleAccounts.get(id) ?? [];
  const codes = new Map<string, { id: string; challenge: string }>();
  const linking = new Map<string, string>();

  const userOf = ({ id, email }: Account) => ({
    id, aud: "authenticated", role: "authenticated", email, created_at: "2026-01-01T00:00:00Z",
    identities: googleOf(id).map((account) => ({ id: account, identity_id: account, user_id: id, provider: "google", identity_data: { email: account } }))
  });
  function sessionOf(person: (typeof people)[number]) {
    const expires_at = Math.floor(Date.now() / 1000) + SECONDS;
    const access_token = createToken({ sub: person.id, email: person.email, role: "authenticated", exp: expires_at, amr: [{ method: "password", timestamp: expires_at - SECONDS }] }, privateKey);
    return { access_token, token_type: "bearer", expires_in: SECONDS, expires_at, refresh_token: person.refreshToken, user: userOf(person) };
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const { pathname, searchParams } = new URL(request.url!, url);
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part);
    const body = Buffer.concat(parts);
    const json = () => JSON.parse(body.toString() || "{}");

    function answer(status: number, content?: unknown) {
      response.writeHead(status, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": request.headers["access-control-request-headers"] ?? "*",
        "Access-Control-Allow-Methods": "*",
        "Content-Type": "application/json"
      });
      response.end(content === undefined ? undefined : JSON.stringify(content));
    }

    if (request.method === "OPTIONS") return answer(204);

    if (pathname === "/auth/v1/.well-known/jwks.json") {
      return answer(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: KEY_ID, alg: "ES256", use: "sig" }] });
    }

    if (pathname === RENEWALS_PATH) {
      renewalsAnswered = json().answered;
      return answer(204);
    }

    if (pathname === "/auth/v1/token") {
      const { email, password, refresh_token, auth_code, code_verifier } = json();
      if (searchParams.get("grant_type") === "pkce") {
        const known = codes.get(auth_code);
        codes.delete(auth_code);
        const isSame = known?.challenge === createHash("sha256").update(String(code_verifier)).digest("base64url");
        return isSame ? answer(200, sessionOf(people.find(({ id }) => id === known!.id)!)) : answer(400, { code: 400, error_code: "bad_code_verifier", msg: "code challenge does not match" });
      }
      if (password && !ways.password) return answer(422, { code: 422, error_code: "email_provider_disabled", msg: "Email logins are disabled" });
      const isRenewal = searchParams.get("grant_type") === "refresh_token";
      const person = people.find((one) => (isRenewal ? refresh_token === one.refreshToken : email === one.email && password === one.password));
      if (isRenewal && !renewalsAnswered) return; // The request stays open, as when a server is stuck.
      if (person) return answer(200, sessionOf(person));
      return isRenewal
        ? answer(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" })
        : answer(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
    }

    if (pathname === "/auth/v1/settings") return answer(200, { external: { email: ways.password, google: ways.google } });

    if (pathname === GOOGLE_PATH) {
      Object.assign(ways, json());
      return answer(204);
    }

    // Google's own page is left out: whoever comes here has chosen `ways.account` there.
    if (pathname === "/auth/v1/authorize") {
      const back = new URL(searchParams.get("redirect_to")!);
      const isLinking = people.find(({ id }) => id === linking.get(searchParams.get("link") ?? ""));
      const person = isLinking ?? people.find(({ id }) => googleOf(id).includes(ways.account));
      if (isLinking) googleAccounts.set(isLinking.id, [...googleOf(isLinking.id), ways.account]);
      if (person) {
        const code = randomBytes(12).toString("hex");
        codes.set(code, { id: person.id, challenge: searchParams.get("code_challenge")! });
        back.searchParams.set("code", code);
      } else {
        back.search = String(new URLSearchParams({ error: "access_denied", error_code: "signup_disabled", error_description: "Signups not allowed for this instance" }));
      }
      response.writeHead(302, { Location: back.href });
      return response.end();
    }

    if (pathname === "/auth/v1/recover") {
      const person = people.find(({ email }) => email === json().email);
      if (person) {
        const token = randomBytes(24).toString("base64url");
        recoveries.set(token, person);
        const site = new URL(searchParams.get("redirect_to") ?? url).origin;
        onRecovery?.(`${site}/api/auth/callback?token_hash=${token}&type=recovery`);
      }
      return answer(200, {});
    }

    if (pathname === "/auth/v1/verify") {
      const { token_hash } = json();
      const person = people.find(({ id }) => id === recoveries.get(token_hash)?.id);
      recoveries.delete(token_hash);
      return person ? answer(200, sessionOf(person)) : answer(403, { code: 403, error_code: "otp_expired", msg: "Email link is invalid or has expired" });
    }

    // A signed address comes without a token, because the browser opens it as a page.
    const [, signedFor] = (request.method === "GET" && /^\/storage\/v1\/object\/sign\/[\w-]+\/([\w-]+)\//.exec(pathname)) || [];
    const token = request.headers.authorization?.replace("Bearer ", "") ?? "";
    const isVisitor = token === PUBLIC_KEY;
    if (!signedFor && !isVisitor && !isGenuine(token, publicKey)) return answer(401, { message: "Not a token of this project" });

    const id = signedFor ?? (isVisitor ? null : JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub);
    const person = people.find((one) => one.id === id);
    if (person && pathname === "/auth/v1/user") {
      if (request.method === "PUT") person.password = json().password ?? person.password;
      return answer(200, userOf(person));
    }
    if (person && pathname === "/auth/v1/user/identities/authorize") {
      const token = randomBytes(12).toString("hex");
      linking.set(token, person.id);
      searchParams.set("link", token);
      return answer(200, { url: `${url}/auth/v1/authorize?${searchParams}` });
    }
    if (person && pathname.startsWith("/auth/v1/user/identities/") && request.method === "DELETE") {
      googleAccounts.set(person.id, googleOf(person.id).filter((account) => account !== decodeURIComponent(pathname.split("/").at(-1)!)));
      return answer(200, {});
    }
    if (person && pathname === "/auth/v1/logout") return answer(204);
    if (!/^\/(rest|storage)\/v1\//.test(pathname)) return answer(404, { message: "Not part of the stand-in" });

    // A browser sends a file as a form with a single part.
    const type = request.headers["content-type"];
    const form = type?.startsWith("multipart/form-data") ? await new Response(body, { headers: { "Content-Type": type } }).formData() : null;
    const file = [...(form?.values() ?? [])].find((value) => value instanceof Blob);
    const target = new URL(signedFor ? request.url!.replace("/object/sign/", "/object/authenticated/") : request.url!, url);
    const reply = await api.handle(
      new Request(target, {
        method: request.method,
        headers: file ? { "Content-Type": file.type } : (request.headers as Record<string, string>),
        body: file ?? (body.length > 0 ? new Uint8Array(body) : undefined)
      }),
      person ? { role: "authenticated", id: person.id } : { role: "anon" }
    );
    const name = searchParams.get("download");
    response.writeHead(reply.status, {
      ...Object.fromEntries(reply.headers),
      ...(name && { "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` }),
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Content-Range"
    });
    response.end(request.method === "HEAD" ? undefined : Buffer.from(await reply.arrayBuffer()));
  }

  // One request that cannot be read must not end the program for everybody.
  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      if (response.headersSent) return response.destroy();
      response.writeHead(error instanceof SyntaxError ? 400 : 500, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" });
      response.end(JSON.stringify({ message: "This request could not be read" }));
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    url,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      })
  };
}
