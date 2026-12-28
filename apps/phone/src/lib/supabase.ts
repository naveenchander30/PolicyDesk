import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";

const env = getSupabaseEnv();
const isBrowser = Platform.OS === "web";

/**
 * The one connection the whole app shares. A second one would not know that the
 * agent has signed in.
 */
export const supabase = createClient(env.url, env.anonKey, {
  auth: {
    // A browser keeps the session in its own storage.
    storage: isBrowser ? undefined : AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

// Timers stop while a phone app is in the background, so the session has to be
// renewed when the agent comes back to it.
if (!isBrowser) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
