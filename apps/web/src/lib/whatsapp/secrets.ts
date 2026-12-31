import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

// Everything here comes from one secret that only the web server has. Each use
// gets its own key, and each key belongs to one connection, so nothing that is
// copied from one place works in another.

export const SECRET_KEY_HELP =
  "This server has no POLICYDESK_SECRET_KEY, so it cannot keep a WhatsApp connection safe. " +
  "Whoever runs PolicyDesk has to add it, see docs/setup.md.";

function serverSecret(): Buffer | null {
  const secret = Buffer.from(process.env.POLICYDESK_SECRET_KEY?.trim() ?? "", "base64");
  return secret.length >= 32 ? secret : null;
}

export function hasServerSecret(): boolean {
  return serverSecret() !== null;
}

function keyFor(use: string, webhookId: string): Buffer {
  const secret = serverSecret();
  if (!secret) throw new Error(SECRET_KEY_HELP);
  return Buffer.from(hkdfSync("sha256", secret, "policydesk", `${use}:${webhookId}`, 32));
}

export function newWebhookId(): string {
  return randomBytes(32).toString("base64url");
}

export function isWebhookId(text: string): boolean {
  return /^[\w-]{43}$/.test(text);
}

export function encrypt(text: string, use: string, webhookId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(use, webhookId), iv);
  const content = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), content].map((part) => (typeof part === "string" ? part : part.toString("base64url"))).join(".");
}

/** Throws when the text was changed, or was encrypted with another secret, for another use or another connection. */
export function decrypt(encrypted: string, use: string, webhookId: string): string {
  const [version, iv, tag, content] = encrypted.split(".");
  if (version !== "v1") throw new Error("Unknown format of a stored secret.");
  const decipher = createDecipheriv("aes-256-gcm", keyFor(use, webhookId), Buffer.from(iv, "base64url"), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(content, "base64url")), decipher.final()]).toString("utf8");
}

/** Proves to the database that a request comes from this server. The database stores only its hash. */
export function serverKey(webhookId: string): string {
  return keyFor("database", webhookId).toString("hex");
}

/** Signs the notifications of this server. */
export const notificationKey = () => keyFor("push", "notifications");

export function serverKeyHash(webhookId: string): string {
  return createHash("sha256").update(serverKey(webhookId)).digest("hex");
}

/** The word that Meta repeats when it checks the address. It is worked out, so it needs no place in the database. */
export function verifyToken(webhookId: string): string {
  return keyFor("verify", webhookId).toString("base64url").slice(0, 32);
}

export function sameText(a: string, b: string): boolean {
  // Hashing first gives both sides the same length, so the time says nothing about either.
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/** Checks Meta's signature over the exact bytes that arrived. */
export function isSignedByMeta(body: Uint8Array, header: string | null, appSecret: string): boolean {
  const signature = header?.match(/^sha256=([0-9a-f]{64})$/i)?.[1];
  if (!signature) return false;
  return timingSafeEqual(createHmac("sha256", appSecret).update(body).digest(), Buffer.from(signature, "hex"));
}
