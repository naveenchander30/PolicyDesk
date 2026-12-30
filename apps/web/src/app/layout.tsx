import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { DARK, LIGHT } from "@policydesk/shared/tokens";
import "./globals.css";
import "./messages.css";
import { fontVariables } from "./fonts/fonts";
import { DemoMark } from "@/components/demo-mark";
import { ToastProvider } from "@/components/toast-context";
import { THEME_CSS } from "@/lib/theme";

const DESCRIPTION = "Clients, policies and premium payments for independent insurance agents";

export const metadata: Metadata = {
  title: { default: "PolicyDesk", template: "%s - PolicyDesk" },
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: "PolicyDesk", title: "PolicyDesk", description: DESCRIPTION },
  // The preview card needs its full address, because other sites load it.
  metadataBase: process.env.SITE_URL ? new URL(process.env.SITE_URL) : undefined
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: LIGHT.stage },
    { media: "(prefers-color-scheme: dark)", color: DARK.stage }
  ]
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Each visit gets a new nonce for its scripts (proxy.ts), so no page may be made in advance.
  await connection();

  return (
    <html lang="en" className={fontVariables}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: THEME_CSS }} />
      </head>
      <body>
        <DemoMark />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
