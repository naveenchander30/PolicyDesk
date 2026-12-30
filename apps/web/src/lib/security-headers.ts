/** Sent with every answer of the web server (next.config.ts). */
export const SECURITY_HEADERS = {
  // Once a browser has seen the site over https, it never tries http again. Browsers ignore this over http.
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  // No other site may show PolicyDesk inside its own page and trick the agent into pressing something.
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  // Other sites never learn which client's page a link was on.
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  // The records of an agency are nothing for a search engine, and neither is its sign-in page.
  "X-Robots-Tag": "noindex, nofollow"
};
