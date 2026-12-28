import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // It is TypeScript and has no build step of its own.
  transpilePackages: ["@policydesk/shared"],
  // Bookmarks and links from before the page got its name keep working.
  redirects: async () => [{ source: "/dashboard", destination: "/today", permanent: true }]
};

export default nextConfig;
