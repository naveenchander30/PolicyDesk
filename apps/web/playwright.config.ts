import { defineConfig } from "@playwright/test";
import { PUBLIC_KEY, SUPABASE_URL } from "./e2e/fake-supabase";

const APP_URL = "http://localhost:3130";

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/fake-supabase.ts",
  webServer: {
    command: "npm run build && npm start -- --hostname localhost --port 3130",
    url: `${APP_URL}/login`,
    timeout: 300_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: PUBLIC_KEY,
      // A test must never message anyone, whatever .env.local says.
      WHATSAPP_PHONE_NUMBER_ID: "",
      WHATSAPP_ACCESS_TOKEN: ""
    }
  },
  use: {
    baseURL: APP_URL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    screenshot: "only-on-failure",
    // Only this computer is reachable, so the tests also run without internet.
    launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"] }
  }
});
