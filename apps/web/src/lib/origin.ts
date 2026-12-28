/** The host of this site as the browser sees it. A proxy in front of it passes the name on in a header. */
export function publicHost(headers: Headers): string | null {
  return (headers.get("x-forwarded-host") ?? headers.get("host"))?.split(",")[0].trim() || null;
}

/** Whether a request comes from a page of this site. Browsers add the origin to every request that changes something. */
export function isFromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  return new URL(origin).host === (publicHost(request.headers) ?? new URL(request.url).host);
}
