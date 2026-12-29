// The part of Supabase's Management API that the setup uses. The answers have the shape of the official description
// (https://api.supabase.com/api/v1-json). The SQL runs in a real Postgres, which the caller brings along.

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export type Row = Record<string, unknown>;
/** Runs SQL like the SQL Editor and returns the rows of the last statement. */
type Editor = (query: string) => Promise<Row[]>;
type Trouble = "refuse" | "lose the answer" | "never arrive";

export const TOKEN = `sbp_${"0123456789abcdef".repeat(2)}01234567`;
export const REF = "abcdefghijklmnopqrst";
export const PUBLIC_KEY = "sb_publishable_of_the_stand_in";
export const SECRET_KEY = "sb_secret_of_the_stand_in";

type Options = {
  editor: Editor;
  /** The SQL Editor may not do this. */
  createAccount: (email: string) => Promise<unknown>;
  port?: number;
};

export async function startManagementApi({ editor, createAccount, port = 0 }: Options) {
  const api = {
    url: "",
    projects: [{ id: REF, ref: REF, name: "PolicyDesk", region: "ap-south-1", status: "ACTIVE_HEALTHY", organization_slug: "my-org", organization_id: "my-org", created_at: "2026-12-01T00:00:00Z" }],
    plan: "free",
    keys: [
      { name: "default", type: "publishable", api_key: PUBLIC_KEY as string | null },
      { name: "default", type: "secret", api_key: SECRET_KEY as string | null }
    ],
    signIn: { disable_signup: false, site_url: "http://localhost:3000", uri_allow_list: "", smtp_host: null, mailer_templates_recovery_content: "<h2>Reset Password</h2>" } as Row,
    /** Requests, as "METHOD path". */
    asked: [] as string[],
    queries: [] as string[],
    created: null as Row | null,
    /** What happens to the first query with this text in it. */
    trouble: null as { on: string; what: Trouble } | null,
    /** Everything after the trouble finds no server. */
    isGone: false,
    editor
  };

  const server = createServer(async (request, response) => {
    let text = "";
    for await (const part of request) text += part;
    const body = text ? JSON.parse(text) : {};
    const path = request.url!.split("?")[0];
    api.asked.push(`${request.method} ${path}`);
    const answer = (status: number, content: unknown) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(content));
    if (api.isGone) return request.socket.destroy();

    if (path === "/auth/v1/admin/users") {
      if (request.headers.apikey !== SECRET_KEY) return answer(401, { message: "Invalid API key" });
      const [{ taken }] = await api.editor(`select count(*)::int as taken from auth.users where email = '${body.email}'`);
      if (taken) return answer(422, { code: 422, error_code: "email_exists", msg: "A user with this email address has already been registered" });
      await createAccount(body.email);
      return answer(200, { email: body.email });
    }
    if (request.headers.authorization !== `Bearer ${TOKEN}`) return answer(401, { message: "Unauthorized" });

    const project = /^\/v1\/projects\/(\w{20})\/(.+)$/.exec(path);
    switch (`${request.method} ${project ? project[2] : path.replace("/v1/", "")}`) {
      case "GET projects":
        api.projects.forEach((one) => one.status === "COMING_UP" && (one.status = "ACTIVE_HEALTHY"));
        return answer(200, api.projects);
      case "GET organizations":
        return answer(200, [{ id: "my-org", slug: "my-org", name: "My organisation" }]);
      case "GET organizations/my-org":
        return answer(200, { id: "my-org", name: "My organisation", plan: api.plan, opt_in_tags: [], allowed_release_channels: ["ga"] });
      case "POST projects":
        api.created = body;
        api.projects.push({ ...api.projects[0], id: REF, ref: REF, name: body.name, region: body.region_selection.code, status: "COMING_UP", organization_slug: body.organization_slug, organization_id: "my-org", created_at: "2026-12-29T00:00:00Z" });
        return answer(201, api.projects.at(-1));
      case "GET api-keys":
        return answer(200, api.keys);
      case "GET config/auth":
        return answer(200, api.signIn);
      case "PATCH config/auth":
        // Free projects with Supabase's own mail service keep Supabase's texts.
        if (api.plan === "free" && !api.signIn.smtp_host && Object.keys(body).some((key) => key.startsWith("mailer_"))) {
          return answer(400, { message: "Email templates cannot be modified on the free tier without custom SMTP" });
        }
        return answer(200, Object.assign(api.signIn, body));
      case "POST database/query": {
        api.queries.push(body.query);
        const trouble = api.trouble && body.query.includes(api.trouble.on) ? api.trouble.what : null;
        if (trouble) api.trouble = null;
        if (trouble === "refuse") return answer(400, { message: "Failed to run sql query: ERROR:  57014: canceling statement due to statement timeout\n" });
        if (trouble === "never arrive") {
          api.isGone = true;
          return request.socket.destroy();
        }
        try {
          const rows = await api.editor(body.query);
          return trouble ? request.socket.destroy() : answer(201, rows);
        } catch (error) {
          return answer(400, { message: `Failed to run sql query: ERROR:  ${(error as Error).message}\n` });
        }
      }
    }
    return answer(404, { message: "Not part of the stand-in" });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  api.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return Object.assign(api, { stop: () => new Promise((resolve) => server.close(resolve).closeAllConnections()) });
}
