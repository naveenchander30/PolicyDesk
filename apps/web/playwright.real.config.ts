import { defineConfig } from "@playwright/test";
import { PUBLIC_KEY } from "../../supabase/real/backend.ts";
import { APP_PORT, APP_URL, BACKEND_URL, WHATSAPP_URL } from "./e2e-real/servers.ts";

// The app against Supabase's own servers in Docker: npm run test:real
export default defineConfig({
  testDir: "e2e-real",
  globalSetup: "./e2e-real/servers.ts",
  globalTimeout: 20 * 60_000,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  webServer: {
    command: `npm run build && npm start -- --hostname 127.0.0.1 --port ${APP_PORT}`,
    url: `${APP_URL}/api/auth/callback`,
    timeout: 300_000,
    env: {
      POLICYDESK_BUILD_DIR: ".next-real",
      NEXT_PUBLIC_SUPABASE_URL: BACKEND_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: PUBLIC_KEY,
      WHATSAPP_DEMO_URL: WHATSAPP_URL,
      POLICYDESK_SECRET_KEY: Buffer.alloc(32, 1).toString("base64")
    }
  },
  use: {
    baseURL: APP_URL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    screenshot: "only-on-failure"
  }
});
