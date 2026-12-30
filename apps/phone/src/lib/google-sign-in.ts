import AsyncStorage from "@react-native-async-storage/async-storage";
import { CryptoDigestAlgorithm, digest, getRandomValues } from "expo-crypto";
import { Linking } from "react-native";
import { TEXTS } from "@policydesk/shared/texts";
import { openGoogleClient, project, supabase } from "./supabase";

// Holds the secret without which the answer from Google is worth nothing.
const STORED_AS = "policydesk-google";

/**
 * Opens the page of the web app that leads to Google and back to this app. Any app could take the link that opens
 * this one, so Supabase gives its answer to the web app only, which first asks whoever holds the phone.
 */
export async function openGoogle(): Promise<void> {
  if (!project.address) throw new Error("This app does not know the address of PolicyDesk, so Google cannot lead back to it.");
  const { data, error } = await withCrypto(() =>
    openGoogleClient(STORED_AS).auth.signInWithOAuth({ provider: "google", options: { skipBrowserRedirect: true } }),
  );
  if (error) throw error;
  const challenge = /[?&]code_challenge=([\w-]+)/.exec(data.url)?.[1] ?? "";
  await Linking.openURL(`${project.address}/phone/sign-in?challenge=${challenge}`);
}

const ANSWER = /^policydesk:\/\/signed-in\/?\?code=([\w-]+)$/i;

// Android gives the link that started the app again each time it is asked.
const seen = new Set<string>();

/** Whether a link is an answer from Google that was not used yet. */
export function isNewAnswer(link: string | null): link is string {
  if (!link || seen.has(link) || !ANSWER.test(link)) return false;
  seen.add(link);
  return true;
}

/** Signs in with the answer from Google. Whatever goes wrong is thrown as something for the screen. */
export async function finishGoogle(link: string): Promise<void> {
  try {
    const { data, error } = await openGoogleClient(STORED_AS).auth.exchangeCodeForSession(ANSWER.exec(link)?.[1] ?? "");
    // Without the secret, this phone did not ask.
    if (error?.name === "AuthPKCECodeVerifierMissingError" || error?.status === 400) throw new Error(TEXTS.google.unfinished);
    if (error) throw error;
    const { access_token, refresh_token } = data.session;
    const signedIn = await supabase.auth.setSession({ access_token, refresh_token });
    if (signedIn.error) throw signedIn.error;
  } finally {
    await AsyncStorage.removeItem(STORED_AS);
  }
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
