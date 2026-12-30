import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";

// Every visitor's session is renewed from the address of this one server, and Supabase allows each address only so many
// renewals. A stranger who sends made-up sessions must not use them up, and an agent must not lose theirs when
// somebody did.

type Cookies = { name: string; value: string }[];

const SESSION = /-auth-token(\.\d+)?$/;
const KEYS_LAST_MS = 10 * 60_000;

let known: { url: string; keys: { kid?: string }[]; until: number } | null = null;

/** The public keys of the project. Older projects sign with a shared secret and have none. Null without an answer. */
async function signingKeys(url: string): Promise<{ kid?: string }[] | null> {
  if (known?.url === url && known.until > Date.now()) return known.keys;
  try {
    const response = await fetch(`${url}/auth/v1/.well-known/jwks.json`, { signal: AbortSignal.timeout(3000) });
    const { keys } = await response.json();
    if (!response.ok || !Array.isArray(keys)) return null;
    known = { url, keys, until: Date.now() + KEYS_LAST_MS };
    return keys;
  } catch {
    return null;
  }
}

/** The token in the cookies, which are split when they are long. Null for a session that cannot be read. */
function readSession(cookies: Cookies): { access_token: string; expires_at: number } | null {
  try {
    const number = (name: string) => Number(/\.(\d+)$/.exec(name)?.[1] ?? -1);
    const text = [...cookies].sort((a, b) => number(a.name) - number(b.name)).map(({ value }) => value).join("");
    const session = JSON.parse(text.startsWith("base64-") ? Buffer.from(text.slice(7), "base64url").toString() : text);
    return typeof session.access_token === "string" ? session : null;
  } catch {
    return null;
  }
}

/** Leaves out a session that would be renewed but was never signed by the project. */
export async function withoutForgedSession(cookies: Cookies): Promise<Cookies> {
  const parts = cookies.filter(({ name }) => SESSION.test(name));
  if (parts.length === 0) return cookies;
  const others = cookies.filter(({ name }) => !SESSION.test(name));

  const session = readSession(parts);
  if (!session) return others;
  // The library renews a session a little before its end. Until then nothing is asked for.
  if (session.expires_at * 1000 > Date.now() + 2 * 60_000) return cookies;

  const { url, anonKey } = getSupabaseEnv();
  const keys = await signingKeys(url);
  if (!keys?.length) return cookies;
  const kid = kidOf(session.access_token);
  if (!keys.some((key) => key.kid === kid)) return others;
  const visitor = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await visitor.auth.getClaims(session.access_token, { allowExpired: true, jwks: { keys: keys as never } });
  return data ? cookies : others;
}

function kidOf(token: string): unknown {
  try {
    return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString()).kid;
  } catch {
    return undefined;
  }
}

/** To the library "too many requests" is final, and it forgets the session. It is no worse than a server that is down. */
async function fetchPatiently(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status !== 429 || !String(input).includes("grant_type=refresh_token")) return response;
  return Response.json({ message: "Too many sessions were renewed at once." }, { status: 503 });
}

/** A connection for whoever sent these cookies. */
export function createSessionClient(cookies: Omit<CookieMethodsServer, "getAll"> & { getAll: () => Cookies }, isSecure: boolean) {
  const env = getSupabaseEnv();
  let checked: Promise<Cookies> | undefined;
  const changed = new Set<string>();
  return createServerClient(env.url, env.anonKey, {
    cookieOptions: { secure: isSecure },
    global: { fetch: fetchPatiently },
    cookies: {
      getAll: async () => {
        // What the library itself has just written needs no check.
        if (changed.size > 0) return cookies.getAll();
        return (checked ??= withoutForgedSession(cookies.getAll()));
      },
      setAll: (list, headers) => {
        list.forEach(({ name }) => changed.add(name));
        return cookies.setAll?.(list, headers);
      }
    }
  });
}
