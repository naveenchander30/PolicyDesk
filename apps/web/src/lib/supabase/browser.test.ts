// @vitest-environment node

import { afterEach, expect, it, vi } from "vitest";
import { createBrowserSupabaseClient } from "./browser";

afterEach(() => vi.unstubAllEnvs());

it("can be made while the server draws a page", () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  expect(createBrowserSupabaseClient()).toBeDefined();
});
