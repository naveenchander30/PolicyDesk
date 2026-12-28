import { Platform } from "react-native";
// Declares `globalThis.expo`.
import type {} from "expo";

/** A random id for a new row, of the kind the database makes itself (UUID version 4). */
export function newId(): string {
  // React Native has no `crypto`, but Expo offers the phone's own generator.
  if (Platform.OS !== "web") return globalThis.expo.uuidv4();

  // `crypto.randomUUID` is missing when the page is not opened through https or localhost.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
