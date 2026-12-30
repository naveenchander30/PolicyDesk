import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { AuthRetryableFetchError, isAuthRetryableFetchError } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { contentSecurityPolicy } from "@/lib/content-policy";
import { getSupabaseEnv } from "@/lib/env";
import { isHttps } from "@/lib/origin";
import { OUTAGE_PAGE } from "@/lib/outage-page";

// Left alone, the library keeps trying for 25 seconds when Supabase is down.
const LONGEST_WAIT_MS = 5000;

// The start page, and the pages for agents who forgot their password, for connecting a phone, and for clients who read
// the privacy policy. Nobody is signed in there, and none of these pages shows anything private.
const OPEN_PAGES = ["/", "/forgot-password", "/reset-password", "/phone", "/privacy"];

function giveUpAfter(ms: number) {
  return new Promise<{ data: null; error: AuthRetryableFetchError }>((resolve) => {
    setTimeout(() => resolve({ data: null, error: new AuthRetryableFetchError("No answer", 0) }), ms);
  });
}

/** Lets in who may come in, and says what the page may load. Next.js reads the nonce from the request. */
export async function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy(btoa(crypto.randomUUID()));
  request.headers.set("Content-Security-Policy", policy);
  const response = await answer(request);
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

async function answer(request: NextRequest): Promise<NextResponse> {
  if (OPEN_PAGES.includes(request.nextUrl.pathname)) return NextResponse.next({ request });

  const env = getSupabaseEnv();
  const renewedCookies: Parameters<SetAllCookies>[0] = [];
  const renewedHeaders = new Headers();

  const supabase = createServerClient(env.url, env.anonKey, {
    cookieOptions: { secure: isHttps(request.headers, request.nextUrl.protocol) },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      // Called when an expired session is renewed. The new cookies must reach
      // both the page being rendered now and the browser.
      setAll(cookies, headers) {
        cookies.forEach(({ name, value }) => request.cookies.set(name, value));
        renewedCookies.push(...cookies);
        Object.entries(headers).forEach(([name, value]) => renewedHeaders.set(name, value));
      }
    }
  });

  function withRenewedSession(response: NextResponse) {
    renewedCookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
    renewedHeaders.forEach((value, name) => response.headers.set(name, value));
    return response;
  }

  // getClaims() verifies the token. getSession() only reads the cookie, which a
  // visitor can edit, so it must not decide who gets in.
  const { data, error } = await Promise.race([supabase.auth.getClaims(), giveUpAfter(LONGEST_WAIT_MS)]);
  const isSignedIn = Boolean(data?.claims);
  const { pathname, search } = request.nextUrl;

  if (pathname === "/login") {
    return withRenewedSession(
      isSignedIn ? NextResponse.redirect(new URL("/today", request.url)) : NextResponse.next({ request })
    );
  }

  // Without an answer nobody knows whether the agent is signed in, so asking for
  // the password would be wrong.
  if (isAuthRetryableFetchError(error)) {
    return new NextResponse(OUTAGE_PAGE, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
    });
  }

  if (!isSignedIn) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname + search);
    return withRenewedSession(NextResponse.redirect(loginUrl));
  }

  return withRenewedSession(NextResponse.next({ request }));
}

// Every page goes through here, so a new page is private by default. The icons, the manifest and the preview card are for visitors who are not signed in.
export const config = {
  matcher: [
    "/",
    "/((?!_next/static|_next/image|favicon.ico|(?:icon\\.svg|apple-icon\\.png|opengraph-image\\.png|manifest\\.webmanifest|icons/[a-z0-9-]+\\.png)$|api/).+)"
  ]
};
