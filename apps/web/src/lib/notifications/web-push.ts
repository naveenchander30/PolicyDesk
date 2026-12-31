import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";
import { notificationKey } from "@/lib/whatsapp/secrets";

// How a notification reaches a browser that is closed: encrypted for this one browser (RFC 8291), and signed, so that
// the browser's own service takes it only from this server (RFC 8292).

export type WebKeys = { p256dh: string; auth: string };

const bytes = (text: string) => Buffer.from(text, "base64url");
const CURVE = "prime256v1";
const LASTS_SECONDS = 24 * 60 * 60;
// Push services want somebody to write to when something is wrong with the sender.
const SENDER = "https://github.com/naveenchander30/PolicyDesk";

/** The services of Chrome, Edge, Firefox and Safari. The server sends nothing to any other address it is given. */
export function isPushAddress(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, port, username } = new URL(address);
  return protocol === "https:" && !port && !username &&
    /^(fcm\.googleapis\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/.test(hostname);
}

export function isWebKeys(keys: unknown): keys is WebKeys {
  const { p256dh, auth } = (keys ?? {}) as Partial<WebKeys>;
  return typeof p256dh === "string" && typeof auth === "string" && bytes(p256dh).length === 65 && bytes(p256dh)[0] === 4 && bytes(auth).length === 16;
}

function signer() {
  const pair = createECDH(CURVE);
  pair.setPrivateKey(notificationKey());
  return pair;
}

/** What a browser needs to know to accept notifications from this server, and only from it. */
export const publicPushKey = () => signer().getPublicKey("base64url");

export function encryptFor({ p256dh, auth }: WebKeys, text: string, salt = randomBytes(16), sender = newPair()): Buffer {
  const receiver = bytes(p256dh);
  const own = sender.getPublicKey();
  const shared = Buffer.from(
    hkdfSync("sha256", sender.computeSecret(receiver), bytes(auth), Buffer.concat([Buffer.from("WebPush: info\0"), receiver, own]), 32)
  );
  const key = hkdfSync("sha256", shared, salt, "Content-Encoding: aes128gcm\0", 16);
  const nonce = hkdfSync("sha256", shared, salt, "Content-Encoding: nonce\0", 12);
  const cipher = createCipheriv("aes-128-gcm", Buffer.from(key), Buffer.from(nonce));
  // The 2 marks the end of the only part.
  const content = Buffer.concat([cipher.update(text, "utf8"), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([own.length]), own, content]);
}

function newPair() {
  const pair = createECDH(CURVE);
  pair.generateKeys();
  return pair;
}

function authorization(address: string): string {
  const pair = signer();
  const point = pair.getPublicKey();
  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC", crv: "P-256", d: notificationKey().toString("base64url"),
      x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url")
    }
  });
  const json = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = `${json({ typ: "JWT", alg: "ES256" })}.${json({
    aud: new URL(address).origin, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: SENDER
  })}`;
  const signature = sign("sha256", Buffer.from(claims), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `vapid t=${claims}.${signature}, k=${point.toString("base64url")}`;
}

export function sendToBrowser(address: string, keys: WebKeys, text: string): Promise<Response> {
  return fetch(address, {
    method: "POST",
    headers: {
      Authorization: authorization(address), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
      TTL: String(LASTS_SECONDS), Urgency: "high"
    },
    body: new Uint8Array(encryptFor(keys, text)),
    redirect: "error",
    signal: AbortSignal.timeout(5000)
  });
}
