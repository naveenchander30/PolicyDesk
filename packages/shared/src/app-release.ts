/** The path at which the web app says which Android app is the newest for it. */
export const APP_RELEASE_PATH = "/api/app";

export type AppRelease = {
  version: string;
  /** Android installs an update only when this is higher. */
  versionCode: number;
  url: string;
  /** In bytes. */
  size: number;
};
