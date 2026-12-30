import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // The demo and the check against real servers keep their own build beside yours.
  distDir: process.env.POLICYDESK_BUILD_DIR || ".next",
  // The badge for developers would only puzzle someone who is looking around.
  devIndicators: process.env.POLICYDESK_DEMO ? false : undefined,
  // The development server would write a file for coding agents into the folder, for each of these.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // It is TypeScript and has no build step of its own.
  transpilePackages: ["@policydesk/shared"],
  // Bookmarks and links from before the page got its name keep working.
  redirects: async () => [{ source: "/dashboard", destination: "/today", permanent: true }],
  headers: async () => [
    { source: "/:path*", headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })) }
  ],
  // Nobody needs to know what the site is made with.
  poweredByHeader: false
};

export default nextConfig;
