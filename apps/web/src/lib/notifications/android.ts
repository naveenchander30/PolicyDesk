import { createPrivateKey, sign } from "node:crypto";

// How a notification reaches the Android app: through Firebase Cloud Messaging, with the key of the Firebase project
// that the app was built with. Unlike those of a
// browser, these are not encrypted for the phone alone: Google could read them on the way. The privacy page says so.

type ServerKey = { project_id: string; client_email: string; private_key: string };

const TOKENS = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const LIMIT_MS = 5000;

/** The key file of the Firebase project, as it is or in base64. Null when there is none. */
export function firebaseKey(): ServerKey | null {
  const setting = process.env.POLICYDESK_FIREBASE_KEY?.trim();
  if (!setting) return null;
  try {
    const key = JSON.parse(setting.startsWith("{") ? setting : Buffer.from(setting, "base64").toString()) as Partial<ServerKey>;
    if (!/^[a-z0-9-]+$/.test(key.project_id ?? "") || !key.client_email || !key.private_key) throw new Error();
    return key as ServerKey;
  } catch {
    console.error("POLICYDESK_FIREBASE_KEY is not the key file of a Firebase project, so the Android app gets no notifications.");
    return null;
  }
}

export function isPhoneAddress(address: unknown): address is string {
  return typeof address === "string" && /^[\w:.-]{60,1000}$/.test(address);
}

let access: { of: string; token: string; until: number } | null = null;

/** Google gives a token for an hour in exchange for a signed request. */
async function accessToken({ client_email, private_key }: ServerKey): Promise<string> {
  if (access?.of === client_email && access.until > Date.now()) return access.token;
  const now = Math.floor(Date.now() / 1000);
  const json = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = `${json({ alg: "RS256", typ: "JWT" })}.${json({ iss: client_email, scope: SCOPE, aud: TOKENS, iat: now, exp: now + 3600 })}`;
  const signature = sign("sha256", Buffer.from(claims), createPrivateKey(private_key)).toString("base64url");
  const response = await fetch(TOKENS, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${claims}.${signature}` }),
    signal: AbortSignal.timeout(LIMIT_MS)
  });
  const answer = await response.json().catch(() => null);
  if (!response.ok || typeof answer?.access_token !== "string") throw new Error(`Google refused the Firebase key: ${response.status}`);
  access = { of: client_email, token: answer.access_token, until: Date.now() + (Number(answer.expires_in) - 300) * 1000 };
  return answer.access_token;
}

type PhoneNotice = { title: string; body: string; url: string; tag: string };

export async function sendToPhone(key: ServerKey, address: string, { title, body, url, tag }: PhoneNotice): Promise<Response> {
  return fetch(`https://fcm.googleapis.com/v1/projects/${key.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(key)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: { token: address, notification: { title, body }, data: { url }, android: { priority: "HIGH", ttl: "86400s", notification: { tag } } }
    }),
    signal: AbortSignal.timeout(LIMIT_MS)
  });
}
