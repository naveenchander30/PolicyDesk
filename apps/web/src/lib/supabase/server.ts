import { cookies, headers } from "next/headers";
import { isHttps } from "@/lib/origin";
import { createSessionClient } from "./session";

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();

  return createSessionClient(
    {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot set cookies. proxy.ts renews the session
          // before they run, so nothing is lost here.
        }
      }
    },
    isHttps(await headers())
  );
}
