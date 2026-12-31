import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { vi } from "vitest";
import { createStandIn, DEMO } from "../../demo/whatsapp";
import { createDataApi } from "../../../../supabase/tests/data-api";
import { startMessages } from "../../../../supabase/tests/message-project";
import { GET as confirmWebhook, POST as receiveWebhook } from "@/app/api/webhooks/whatsapp/[id]/route";

export const APP = "http://app.test";
const DATABASE = "http://database.test";
const WHATSAPP = "http://localhost:3200";
const PUBLIC_KEY = "public-key";

type Send = (request: Request) => Promise<Response>;

/**
 * The app's own routes between a real Postgres with the real access rules and
 * the WhatsApp stand-in, all inside this process.
 */
export async function startChatApp() {
  const project = await startMessages({ open: false });
  const data = createDataApi(project);
  const agents: Record<string, string> = { a: project.agentA, b: project.agentB };

  const webhookRoute: Send = (request) => {
    const context = { params: Promise.resolve({ id: new URL(request.url).pathname.split("/").pop()! }) };
    return request.method === "GET" ? confirmWebhook(request, context) : receiveWebhook(request, context);
  };

  const app = {
    ...project,
    data,
    webhookRoute,
    standIn: createStandIn({ url: WHATSAPP, delayMs: 0, send: webhookRoute }),
    /** Every request to WhatsApp, as "METHOD path". */
    asked: [] as string[],
    /** While set, these answer instead of the real thing. */
    whatsApp: null as Send | null,
    /** The push services of browsers and phones. */
    push: null as Send | null,
    database: null as ((request: Request) => Response | undefined) | null,
    session: null as unknown as SupabaseClient,

    /** Whose browser the next requests come from. */
    signIn(agent: "a" | "b" | null) {
      app.session = createClient(DATABASE, PUBLIC_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
        ...(agent && { global: { headers: { Authorization: `Bearer ${agent}` } } })
      });
      vi.spyOn(app.session.auth, "getClaims").mockResolvedValue(
        { data: agent && { claims: { sub: agents[agent] } }, error: null } as never
      );
    },

    /** Everything empty but one client, Asha, of agent A. */
    async reset() {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", DATABASE);
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", PUBLIC_KEY);
      vi.stubEnv("POLICYDESK_SECRET_KEY", Buffer.alloc(32, 7).toString("base64"));
      vi.stubEnv("WHATSAPP_DEMO_URL", WHATSAPP);
      vi.stubGlobal("fetch", network);
      app.standIn = createStandIn({ url: WHATSAPP, delayMs: 0, send: webhookRoute });
      app.asked = [];
      app.whatsApp = null;
      app.push = null;
      app.database = null;
      data.files.clear();
      app.signIn("a");
      return project.startOver();
    }
  };

  async function network(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const request = new Request(input, init);
    if (request.url.startsWith(WHATSAPP)) {
      app.asked.push(`${request.method} ${new URL(request.url).pathname}`);
      return (app.whatsApp ?? app.standIn.handle)(request);
    }
    if (app.push && /^https:\/\/(fcm|oauth2)\.googleapis\.com\//.test(request.url)) return app.push(request);
    if (!request.url.startsWith(DATABASE)) throw new Error(`Unexpected request to ${request.url}`);

    const broken = app.database?.(request);
    if (broken) return broken;
    const token = request.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    return data.handle(request, agents[token] ? { role: "authenticated", id: agents[token] } : { role: "anon" });
  }

  return app;
}

export const connectionForm = {
  numberId: DEMO.numberId, accountId: DEMO.accountId, accessToken: DEMO.accessToken, appSecret: DEMO.appSecret
};

export const ask = (method: string, body?: unknown) =>
  new Request(APP, { method, headers: { Origin: APP }, body: body === undefined ? undefined : JSON.stringify(body) });
