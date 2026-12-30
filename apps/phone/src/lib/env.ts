type EnvSource = Record<string, string | undefined>;

export type SupabaseEnv = {
  url: string;
  anonKey: string;
  /** Of the web app. Missing in an app that was built for one project. */
  address?: string;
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

/** The project that this app was built for. Null in an app that is told its server on the phone. */
export function getSupabaseEnv(source: EnvSource = readPublicEnv()): SupabaseEnv | null {
  const url = source.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = source.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url && !anonKey) return null;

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
