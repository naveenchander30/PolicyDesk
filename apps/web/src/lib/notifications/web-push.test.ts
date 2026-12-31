// @vitest-environment node

import { createECDH, createPublicKey, verify } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { encryptFor, isPushAddress, isWebKeys, publicPushKey, sendToBrowser } from "./web-push";

const KEYS = { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" };

beforeEach(() => vi.stubEnv("POLICYDESK_SECRET_KEY", Buffer.alloc(32, 7).toString("base64")));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("encrypts like the example in RFC 8291", () => {
  const sender = createECDH("prime256v1");
  sender.setPrivateKey(Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"));
  const salt = Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url");
  expect(encryptFor(KEYS, "When I grow up, I want to be a watermelon", salt, sender).toString("base64url")).toBe(
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
  );
});

it("signs so that the browser's service can check who sends", async () => {
  const fetched = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
  vi.stubGlobal("fetch", fetched);
  await sendToBrowser("https://fcm.googleapis.com/fcm/send/abc", KEYS, "Hello");

  const [, header, claims, signature, key] = /^vapid t=(.+)\.(.+)\.(.+), k=(.+)$/.exec(fetched.mock.calls[0][1].headers.Authorization)!;
  expect(key).toBe(publicPushKey());
  const point = Buffer.from(key, "base64url");
  const publicKey = createPublicKey({
    format: "jwk",
    key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") }
  });
  expect(verify("sha256", Buffer.from(`${header}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true);
  expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ aud: "https://fcm.googleapis.com" });
});

it.each([
  ["https://fcm.googleapis.com/fcm/send/abc", true],
  ["https://updates.push.services.mozilla.com/wpush/v2/abc", true],
  ["https://web.push.apple.com/abc", true],
  ["https://wns2-by3p.notify.windows.com/w/?token=abc", true],
  ["http://fcm.googleapis.com/fcm/send/abc", false],
  ["https://fcm.googleapis.com:8443/abc", false],
  ["https://fcm.googleapis.com.example.test/abc", false],
  ["https://169.254.169.254/latest", false],
  ["https://localhost/abc", false],
  ["nothing", false]
])("sends to %s: %s", (address, isAllowed) => expect(isPushAddress(address)).toBe(isAllowed));

it("takes only keys that a browser gives", () => {
  expect(isWebKeys(KEYS)).toBe(true);
  for (const keys of [null, {}, { ...KEYS, auth: "short" }, { ...KEYS, p256dh: "AAAA" }]) expect(isWebKeys(keys)).toBe(false);
});
