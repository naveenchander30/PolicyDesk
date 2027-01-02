import { Platform } from "react-native";
import Constants from "expo-constants";
import { Directory, File, Paths } from "expo-file-system";
import { startActivityAsync } from "expo-intent-launcher";
import { APP_RELEASE_PATH, type AppRelease } from "@policydesk/shared/app-release";
import { askServer, webAddress } from "./ask-server";

const LONGEST_WAIT_MS = 10_000;
/** Lets Android's installer read the file, which belongs to this app. */
const MAY_READ = 1;

const folder = () => new Directory(Paths.cache, "update");

/** The newer version of this app, if its PolicyDesk has one. Only a released Android app has a number to compare. */
export async function findUpdate(): Promise<AppRelease | null> {
  const installed = Constants.expoConfig?.android?.versionCode;
  if (Platform.OS !== "android" || !installed || !webAddress()) return null;
  const { release } = await askServer<{ release: AppRelease | null }>(APP_RELEASE_PATH, "GET", undefined, LONGEST_WAIT_MS);
  if (release && release.versionCode > installed && release.url.startsWith("https://github.com/")) return release;
  // What was installed last time is not needed any more.
  if (folder().exists) folder().delete();
  return null;
}

/**
 * Downloads the new version and opens Android's own question whether to install it. Android refuses a file that is not
 * signed with the key of this app. Coming back from that question is no failure: the file stays for the next try.
 */
export async function installUpdate({ version, url, size }: AppRelease, onProgress: (part: number) => void): Promise<void> {
  const file = new File(folder(), `PolicyDesk-${version}.apk`);
  if (!file.exists || file.size !== size) {
    if (folder().exists) folder().delete();
    folder().create({ intermediates: true });
    try {
      await File.createDownloadTask(url, file, { onProgress: ({ bytesWritten }) => onProgress(Math.min(bytesWritten / size, 1)) }).downloadAsync();
    } catch {
      throw new Error("The update could not be downloaded. Check your connection and try again.");
    }
    if (file.size !== size) throw new Error("The update did not arrive whole. Try again.");
  }
  await startActivityAsync("android.intent.action.VIEW", {
    data: file.contentUri,
    type: "application/vnd.android.package-archive",
    flags: MAY_READ,
  });
}
