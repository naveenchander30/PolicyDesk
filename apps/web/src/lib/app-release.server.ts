import type { AppRelease } from "@policydesk/shared/app-release";

/** What the versions of the Android app for this website end with. An edition of its own has its own ending, such as "-client". */
const EDITION = "-client";
const APP_FILE = "PolicyDesk.apk";
const LOOK_AGAIN_S = 15 * 60;
const LONGEST_WAIT_MS = 8_000;

type Release = { tag_name: string; draft: boolean; assets: { name: string; size: number; browser_download_url: string }[] };

/** The number that Android compares, as apps/phone/scripts/set-version.js makes it. Null for a version of another edition. */
export function versionCodeOf(tag: string, edition = EDITION): number | null {
  const [, major, minor, patch, ending] = /^v(\d{1,3})\.(\d{1,3})\.(\d{1,3})(-[a-z]+)?$/.exec(tag) ?? [];
  if (!major || (ending ?? "") !== edition) return null;
  return Number(major) * 1_000_000 + Number(minor) * 1000 + Number(patch);
}

export function newestRelease(releases: Release[], edition = EDITION): AppRelease | null {
  const found = releases.flatMap(({ tag_name, draft, assets }) => {
    const versionCode = versionCodeOf(tag_name, edition);
    const file = assets.find(({ name }) => name === APP_FILE);
    return versionCode === null || draft || !file
      ? []
      : [{ version: tag_name.slice(1).replace(edition, ""), versionCode, url: file.browser_download_url, size: file.size }];
  });
  return found.sort((a, b) => b.versionCode - a.versionCode)[0] ?? null;
}

/** The newest Android app that is published for this website. The server asks GitHub, which allows each address only a few questions an hour. */
export async function fetchAppRelease(): Promise<AppRelease | null> {
  const repository = process.env.POLICYDESK_APP_REPOSITORY || "naveenchander30/PolicyDesk";
  const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=50`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "PolicyDesk" },
    next: { revalidate: LOOK_AGAIN_S },
    signal: AbortSignal.timeout(LONGEST_WAIT_MS)
  });
  if (!response.ok) throw new Error("GitHub did not say which app is the newest.");
  return newestRelease(await response.json());
}
