import AsyncStorage from "@react-native-async-storage/async-storage";
import { CONNECT_PATH, isSecretKey, readAddress, type Connection } from "@policydesk/shared/connect";
import type { SupabaseEnv } from "./env";
import { signOut } from "./sign-out";
import { openProject } from "./supabase";

/** Where this app keeps its records, and the address of the web app that said so. */
export type Server = SupabaseEnv & { address: string };

const STORED_AS = "policydesk-server";

/** The server this phone was connected to. Null when there is none yet. */
export async function storedServer(): Promise<Server | null> {
  const stored = await AsyncStorage.getItem(STORED_AS);
  try {
    return stored ? (JSON.parse(stored) as Server) : null;
  } catch {
    // Damaged. Trying again would never help, but entering the address does.
    return null;
  }
}

/** Asks a web app where its records are. Whatever goes wrong is thrown as a sentence for the screen. */
export async function findServer(typed: string, signal: AbortSignal): Promise<Server> {
  const { origin, host, isPrivate } = readAddress(typed);
  const nothingThere = new Error(`There is no PolicyDesk at ${host}, or it is too old for this app.`);

  let response: Response;
  try {
    response = await fetch(origin + CONNECT_PATH, { signal, credentials: "omit" });
  } catch {
    throw new Error(`${host} does not answer. Check the address and your connection.`);
  }
  // The address on the screen must be the one that answers.
  if (response.url && !response.url.startsWith(`${origin}/`)) {
    throw new Error(`${host} leads to another address. Enter the one that the browser shows in the end.`);
  }
  if (response.status >= 500) throw new Error(`${host} has a problem. Try again later, or tell the person who set it up.`);

  const answer = (await response.json().catch(() => null)) as Partial<Connection> | null;
  if (!response.ok || answer?.app !== "policydesk") throw nothingThere;
  if (answer.version !== 1) throw new Error(`This app is too old for ${host}. Install the newest one.`);
  if (!answer.supabaseUrl || !answer.publicKey) throw nothingThere;
  if (isSecretKey(answer.publicKey)) {
    throw new Error(`${host} gives a secret key to everybody, so it is not safe to use. Tell the person who set it up.`);
  }

  const records = readAddress(answer.supabaseUrl);
  // A phone somewhere else cannot reach it, and a public page has no business in the own network.
  if (records.isPrivate && !isPrivate) throw new Error(`${host} keeps its records where this phone cannot reach them.`);
  return { address: origin, url: records.origin, anonKey: answer.publicKey };
}

/**
 * Moves this phone to another server. Whoever is signed in is signed out first and everything the app has stored is
 * removed, so that nothing of one server ever reaches another one. When signing out fails, the phone stays where it is.
 */
export async function moveTo(server: Server, isConnected: boolean): Promise<void> {
  if (isConnected) await signOut();
  await AsyncStorage.clear();
  await AsyncStorage.setItem(STORED_AS, JSON.stringify(server));
  openProject(server);
}
