import type { Metadata, Viewport } from "next";
import { DARK, LIGHT } from "@policydesk/shared/tokens";
import "./globals.css";
import "./messages.css";
import { fontVariables } from "./fonts/fonts";
import { ToastProvider } from "@/components/toast-context";
import { THEME_CSS } from "@/lib/theme";

export const metadata: Metadata = {
  title: "PolicyDesk",
  description: "Insurance payment tracking for independent agents"
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: LIGHT.stage },
    { media: "(prefers-color-scheme: dark)", color: DARK.stage }
  ]
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={fontVariables}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: THEME_CSS }} />
      </head>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
