import { Stop } from "./terminal.ts";

// Supabase's official Management API: https://supabase.com/docs/reference/api
// The token is kept in memory only.

export type Row = Record<string, unknown>;
export type Project = { ref: string; name: string; region: string; status: string; organization_slug: string };
export type Organization = { slug: string; name: string; plan?: string };
export type Keys = { publicKey: string; secretKey: string | null };

/** Supabase refused a request. `status` is 0 when no answer came at all. */
export class Refused extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const TOKEN_PAGE = "https://supabase.com/dashboard/account/tokens";

/** Whether a key opens only what the access rules allow. Every other key must never reach a web page. */
export function isPublicKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    return JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role === "anon";
  } catch {
    return false;
  }
}

type Addresses = { api: string; projectUrl: (ref: string) => string };

export const SUPABASE: Addresses = { api: "https://api.supabase.com", projectUrl: (ref) => `https://${ref}.supabase.co` };

const wait = (ms: number) => new Promise((resume) => setTimeout(resume, ms));

export function connect(token: string, { api, projectUrl }: Addresses = SUPABASE, pause = wait) {
  async function ask<T>(method: string, path: string, body?: object, longestMs = 60_000): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      let answer: Response;
      let text: string;
      try {
        answer = await fetch(`${api}/v1${path}`, {
          method,
          headers: { Authorization: `Bearer ${token}`, ...(body && { "Content-Type": "application/json" }) },
          body: body && JSON.stringify(body),
          signal: AbortSignal.timeout(longestMs)
        });
        text = await answer.text();
      } catch {
        // Only reading can be repeated without knowing whether the first request arrived.
        if (method === "GET" && attempt < 4) {
          await pause(attempt * 1000);
          continue;
        }
        throw new Refused(0, "No answer came from Supabase. Check your internet connection.");
      }
      if (answer.status === 429 && attempt < 6) {
        await pause(attempt * 5000);
        continue;
      }
      if (answer.ok) return (text ? JSON.parse(text) : null) as T;
      if (answer.status === 401) throw new Refused(401, `Supabase does not accept this access token. Copy it again, or make a new one: ${TOKEN_PAGE}`);
      let reason = text;
      try {
        reason = JSON.parse(text).message ?? text;
      } catch {
        // An answer of something in between, such as a proxy.
      }
      throw new Refused(answer.status, String(reason).slice(0, 1000));
    }
  }

  return {
    projectUrl,
    projects: () => ask<Project[]>("GET", "/projects"),
    organizations: () => ask<Organization[]>("GET", "/organizations"),
    organization: (slug: string) => ask<Organization>("GET", `/organizations/${slug}`),
    createProject: (project: { name: string; organization_slug: string; region: string; db_pass: string }) =>
      ask<Project>("POST", "/projects", {
        name: project.name,
        organization_slug: project.organization_slug,
        db_pass: project.db_pass,
        region_selection: { type: "specific", code: project.region }
      }),

    async keys(ref: string): Promise<Keys> {
      const keys = await ask<{ name: string; type?: string | null; api_key?: string | null }[]>("GET", `/projects/${ref}/api-keys?reveal=true`);
      const find = (type: string, name: string) =>
        (keys.find((key) => key.type === type) ?? keys.find((key) => key.name === name))?.api_key ?? null;
      const publicKey = find("publishable", "anon");
      if (!publicKey || !isPublicKey(publicKey)) {
        throw new Stop(`This project has no public key. Make one here, then run the setup again: ${dashboard(ref, "settings/api-keys")}`);
      }
      return { publicKey, secretKey: find("secret", "service_role") };
    },

    /** Runs SQL as the SQL Editor does and returns the rows of the last statement. Never repeated by itself. */
    sql: <T = Row>(ref: string, query: string) => ask<T[]>("POST", `/projects/${ref}/database/query`, { query }, 5 * 60_000).then((rows) => rows ?? []),

    signInSettings: (ref: string) => ask<Row>("GET", `/projects/${ref}/config/auth`),
    changeSignInSettings: (ref: string, changes: Row) => ask<Row>("PATCH", `/projects/${ref}/config/auth`, changes),

    /** Adds an account through the project's own sign-in server. */
    async createAccount(ref: string, key: string, email: string, password: string): Promise<void> {
      let answer: Response;
      try {
        answer = await fetch(`${projectUrl(ref)}/auth/v1/admin/users`, {
          method: "POST",
          headers: { apikey: key, "Content-Type": "application/json", ...(!key.startsWith("sb_") && { Authorization: `Bearer ${key}` }) },
          body: JSON.stringify({ email, password, email_confirm: true }),
          signal: AbortSignal.timeout(60_000)
        });
      } catch {
        throw new Refused(0, "No answer came from the project.");
      }
      if (answer.ok) return;
      const { msg, message } = await answer.json().catch(() => ({}));
      throw new Refused(answer.status, msg ?? message ?? `The project answered with ${answer.status}.`);
    }
  };
}

export type Supabase = ReturnType<typeof connect>;

/** The exact page of the dashboard for one project. */
export const dashboard = (ref: string, page: string) => `https://supabase.com/dashboard/project/${ref}/${page}`;
