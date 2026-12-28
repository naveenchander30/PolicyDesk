import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // It is TypeScript and has no build step of its own.
  transpilePackages: ["@policydesk/shared"]
};

export default nextConfig;
