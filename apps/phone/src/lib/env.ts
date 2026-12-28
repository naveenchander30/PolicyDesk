type EnvSource = Record<string, string | undefined>;

export type SupabaseEnv = {
  url: string;
  anonKey: string;
};

// Expo copies these settings into a release build only where the full name is
// written out. Reading them through a variable leaves them empty there, and the
// app closes as soon as it is opened.
function readPublicEnv(): EnvSource {
  return {
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
  };
}

export function getSupabaseEnv(source: EnvSource = readPublicEnv()): SupabaseEnv {
  const url = source.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = source.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url) {
    throw new Error("Missing EXPO_PUBLIC_SUPABASE_URL");
  }

  if (!anonKey) {
    throw new Error("Missing EXPO_PUBLIC_SUPABASE_ANON_KEY");
  }

  return {
    url,
    anonKey
  };
}
