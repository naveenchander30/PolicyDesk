// How the phone app finds its server. The web app answers `GET /api/connect` with a `Connection`, and its page "Phone"
// opens the phone app with a link that holds the web app's own address.

/** Both values are public: they are part of every page of the web app too. */
export type Connection = { app: "policydesk"; version: 1; supabaseUrl: string; publicKey: string };

export const CONNECT_PATH = "/api/connect";

export const connectLink = (address: string) => `policydesk://connect?address=${encodeURIComponent(address)}`;

/** The address in such a link, not checked yet. Null for any other link. */
export function addressInLink(link: string): string | null {
  const found = /^policydesk:\/\/connect\/?\?(?:.*&)?address=([^&#]+)/i.exec(link);
  if (!found) return null;
  try {
    return decodeURIComponent(found[1]);
  } catch {
    return null;
  }
}

const PRIVATE_HOST =
  /^(localhost|[a-z0-9-]+\.local|(10|127)(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|\[(::1|f[cd][0-9a-f]{2}:.*|fe80:.*)\])$/;

export type Address = {
  /** "https://policydesk.example", without a path. */
  origin: string;
  /** "policydesk.example", with the port if it has one. */
  host: string;
  /** On this device or in the same network. Only such an address may do without https. */
  isPrivate: boolean;
};

/** Reads an address as somebody types it, with or without https and a path. Throws a sentence for the screen. */
export function readAddress(text: string): Address {
  const typed = text.trim();
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed);
  let url: URL;
  try {
    // Letters from other alphabets can look like Latin ones, so an address with them cannot be judged by reading it.
    if (!/^[\x21-\x7e]+$/.test(typed)) throw new Error("Not plain letters");
    url = new URL(hasScheme ? typed : `http://${typed}`);
  } catch {
    throw new Error("This is not an address. It looks like policydesk.example.com.");
  }

  const isPrivate = PRIVATE_HOST.test(url.hostname);
  if (!url.hostname || url.username || url.password || (!isPrivate && !url.hostname.includes("."))) {
    throw new Error("This is not an address. It looks like policydesk.example.com.");
  }
  if (!hasScheme && !isPrivate) url = new URL(`https://${typed}`);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isPrivate)) {
    throw new Error("The address must begin with https://. Only one in your own network can do without.");
  }
  return { origin: `${url.protocol}//${url.host}`, host: url.host, isPrivate };
}

/** Supabase has a public key for apps, and secret ones that skip every access rule. Those must never leave the server. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return false;
  if (key.startsWith("sb_")) return true;
  const [, payload = ""] = key.split(".");
  if (!payload) return false;
  try {
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).role !== "anon";
  } catch {
    return true;
  }
}
