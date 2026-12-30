/** The host of this site as the browser sees it. A proxy in front of it passes the name on in a header. */
export function publicHost(headers: Headers): string | null {
  return (headers.get("x-forwarded-host") ?? headers.get("host"))?.split(",")[0].trim() || null;
}

/** The address of this site as the browser sees it. */
export function ownOrigin(headers: Headers): string {
  const host = publicHost(headers) ?? "localhost";
  return `${headers.get("x-forwarded-proto")?.split(",")[0] ?? (isThisComputer(host) ? "http" : "https")}://${host}`;
}

/** Whether the browser reached this site over https. A proxy in front of it passes that on in a header. */
export function isHttps(headers: Headers, protocol = ""): boolean {
  return (headers.get("x-forwarded-proto") ?? protocol).split(",")[0].trim().startsWith("https");
}

/** Whether a host is reached from nowhere but the computer it runs on. */
export function isThisComputer(host: string): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host);
}

/** Whether a request comes from a page of this site. Browsers add the origin to every request that changes something. */
export function isFromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  return new URL(origin).host === (publicHost(request.headers) ?? new URL(request.url).host);
}
