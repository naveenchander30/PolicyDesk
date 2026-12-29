import { type Connection, isSecretKey } from "@policydesk/shared/connect";
import { getSupabaseEnv } from "@/lib/env";

const ANYONE = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };

/** Tells the phone app which Supabase project this web app uses. Both values are in the code of every page anyway. */
export function GET() {
  const { url, anonKey } = getSupabaseEnv();
  if (isSecretKey(anonKey)) {
    console.error("NEXT_PUBLIC_SUPABASE_ANON_KEY is a secret key. Replace it with the publishable key, and make a new secret key.");
    return Response.json(
      { error: "This PolicyDesk is set up with a secret key where the public one belongs. The phone cannot connect until that is corrected." },
      { status: 500, headers: ANYONE }
    );
  }
  const connection: Connection = { app: "policydesk", version: 1, supabaseUrl: url, publicKey: anonKey };
  return Response.json(connection, { headers: ANYONE });
}
