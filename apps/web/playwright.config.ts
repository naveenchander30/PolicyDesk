import { defineConfig } from "@playwright/test";
import { FIRST_PORT, PUBLIC_KEY, SUPABASE_URL, WHATSAPP_URL } from "./e2e/fake-supabase";

const APP_URL = `http://localhost:${FIRST_PORT}`;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/fake-supabase.ts",
  // Signing in can take longer than the usual 5 seconds on a busy computer.
  expect: { timeout: 15_000 },
  webServer: {
    command: `npm run build && npm start -- --hostname localhost --port ${FIRST_PORT}`,
    url: `${APP_URL}/login`,
    timeout: 300_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: PUBLIC_KEY,
      // A test must never message anyone, whatever .env.local says.
      WHATSAPP_DEMO_URL: WHATSAPP_URL,
      POLICYDESK_SECRET_KEY: Buffer.alloc(32, 1).toString("base64")
    }
  },
  use: {
    baseURL: APP_URL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    screenshot: "only-on-failure",
    // Only this computer is reachable, so the tests also run without internet.
    launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"] }
  }
});
