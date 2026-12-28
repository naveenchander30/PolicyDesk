"use client";

import "./globals.css";
import { fontVariables } from "./fonts/fonts";
import { THEME_CSS } from "@/lib/theme";

/** Shown when even the frame around the pages fails. It replaces the root layout, so it brings its own styles. */
export default function GlobalError() {
  return (
    <html lang="en" className={fontVariables}>
      <head>
        <title>Something went wrong - PolicyDesk</title>
        <style dangerouslySetInnerHTML={{ __html: THEME_CSS }} />
      </head>
      <body>
        <main className="public-page stage">
          <p className="brand">PolicyDesk</p>
          <div>
            <h1>PolicyDesk could not start.</h1>
            <p role="alert">Your records are safe. Check your connection and try again.</p>
            {/* A full page load, because nothing of the page is left to repair. */}
            <a href="/today" className="button">Try again</a>
          </div>
          <p>If it keeps happening, tell the person who runs PolicyDesk for you.</p>
        </main>
      </body>
    </html>
  );
}
