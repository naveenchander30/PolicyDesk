import AsyncStorage from "@react-native-async-storage/async-storage";
import { CryptoDigestAlgorithm, digest, getRandomValues } from "expo-crypto";
import { Linking } from "react-native";
import { googleProblem, PHONE_LINK } from "@policydesk/shared/sign-in";
import { openGoogleClient, supabase } from "./supabase";

// Holds the secret that makes the answer from Google useless for every other app.
const STORED_AS = "policydesk-google";

/** Opens Google in the phone's browser. Afterwards the browser opens this app with PHONE_LINK. */
export async function openGoogle(): Promise<void> {
  const { data, error } = await withCrypto(() =>
    openGoogleClient(STORED_AS).auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: PHONE_LINK, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
    }),
  );
  if (error) throw error;
  await Linking.openURL(data.url);
}

// Android gives the link that started the app again each time it is asked.
const seen = new Set<string>();

/** Whether a link is an answer from Google that was not used yet. */
export function isNewAnswer(link: string | null): link is string {
  if (!link || seen.has(link) || !/^policydesk:\/\/signed-in\/?[?#]/i.test(link)) return false;
  seen.add(link);
  return true;
}

/** Signs in with the answer from Google. Whatever goes wrong is thrown as something for the screen. */
export async function finishGoogle(link: string): Promise<void> {
  const params = readParams(link);
  const problem = googleProblem(params);
  if (problem) throw new Error(problem);

  try {
    const { data, error } = await openGoogleClient(STORED_AS).auth.exchangeCodeForSession(params.get("code") ?? "");
    // Without the secret, this phone did not ask.
    if (error?.name === "AuthPKCECodeVerifierMissingError" || error?.status === 400) throw new Error(googleProblem(new Map([["error", "google"]]))!);
    if (error) throw error;
    const { access_token, refresh_token } = data.session;
    const signedIn = await supabase.auth.setSession({ access_token, refresh_token });
    if (signedIn.error) throw signedIn.error;
  } finally {
    await AsyncStorage.removeItem(STORED_AS);
  }
}

function readParams(link: string): Map<string, string> {
  const [, query = ""] = /\?([^#]*)/.exec(link) ?? [];
  const params = new Map<string, string>();
  for (const pair of query.split("&")) {
    const [name, value = ""] = pair.split("=");
    try {
      params.set(name, decodeURIComponent(value));
    } catch {
      // Not from Supabase.
    }
  }
  return params;
}

/**
 * React Native has no `crypto`. Without it the library would make the secret from predictable numbers and send it
 * along in readable form. It is there only for this moment, because other parts of the library expect all of it.
 */
async function withCrypto<T>(work: () => Promise<T>): Promise<T> {
  const scope = globalThis as { crypto?: unknown };
  if (scope.crypto) return work();
  scope.crypto = { getRandomValues, subtle: { digest: (_: string, data: BufferSource) => digest(CryptoDigestAlgorithm.SHA256, data) } };
  try {
    return await work();
  } finally {
    delete scope.crypto;
  }
}
