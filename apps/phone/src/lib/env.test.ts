import { transformFileSync } from "@babel/core";
import { getSupabaseEnv } from "./env";

describe("getSupabaseEnv", () => {
  it("returns the Supabase public configuration when both values exist", () => {
    expect(
      getSupabaseEnv({
        EXPO_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        EXPO_PUBLIC_SUPABASE_ANON_KEY: "anon-key"
      })
    ).toEqual({
      url: "https://example.supabase.co",
      anonKey: "anon-key"
    });
  });

  it("has none in an app that is told its server on the phone", () => {
    expect(getSupabaseEnv({ EXPO_PUBLIC_SUPABASE_URL: "", EXPO_PUBLIC_SUPABASE_ANON_KEY: "" })).toBeNull();
  });

  it("throws a clear error when the Supabase URL is missing", () => {
    expect(() =>
      getSupabaseEnv({
        EXPO_PUBLIC_SUPABASE_ANON_KEY: "anon-key"
      })
    ).toThrow("Missing EXPO_PUBLIC_SUPABASE_URL");
  });

  it("throws a clear error when the Supabase anon key is missing", () => {
    expect(() =>
      getSupabaseEnv({
        EXPO_PUBLIC_SUPABASE_URL: "https://example.supabase.co"
      })
    ).toThrow("Missing EXPO_PUBLIC_SUPABASE_ANON_KEY");
  });

  it("finds the configuration in a release build", () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = "https://release.supabase.co";
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "release-key";
    const releaseBuild = { name: "metro", platform: "android", isDev: false };
    const compiled = transformFileSync(require.resolve("./env"), { caller: releaseBuild });

    // An installed app has no process.env, so the values have to be in the code itself.
    const release = {} as typeof import("./env");
    new Function("exports", "process", compiled!.code!)(release, { env: {} });

    expect(release.getSupabaseEnv()).toEqual({
      url: "https://release.supabase.co",
      anonKey: "release-key"
    });
  });
});
