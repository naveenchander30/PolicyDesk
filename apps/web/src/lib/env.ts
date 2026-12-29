type EnvSource = Record<string, string | undefined>;

export type SupabaseEnv = {
  url: string;
  anonKey: string;
};

// Next.js copies these settings into the browser code only where the full name
// is written out. Reading them through a variable leaves them empty there, and
// then nobody can sign in.
function readPublicEnv(): EnvSource {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  };
}

export function getSupabaseEnv(source: EnvSource = readPublicEnv()): SupabaseEnv {
  const url = source.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = source.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL in apps/web/.env.local. Run: npm run setup");
  }

  if (!anonKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_ANON_KEY in apps/web/.env.local. Run: npm run setup");
  }

  return {
    url,
    anonKey
  };
}
