import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";

/** The value of a setting in a .env file, or null. */
export function valueOf(text: string, key: string): string | null {
  const found = new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*(.*?)[ \\t\\r]*$`, "m").exec(text)?.[1];
  return found ? found.replace(/^(["'])(.*)\1$/, "$2") || null : null;
}

/** The same text with one setting changed. Everything else stays, also notes and other settings. */
export function withValue(text: string, key: string, value: string): string {
  const line = new RegExp(`^[ \\t]*${key}[ \\t]*=.*$`, "m");
  if (line.test(text)) return text.replace(line, () => `${key}=${value}`);
  return `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}${key}=${value}\n`;
}

export type SettingsFile = { path: string; text: string; changes: { key: string; from: string | null; to: string }[] };

/** What has to change in a file so that it has these settings. */
export function compare(path: string, wanted: Record<string, string>): SettingsFile {
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  const changes = Object.entries(wanted)
    .map(([key, to]) => ({ key, from: valueOf(text, key), to }))
    .filter(({ from, to }) => from !== to);
  return { path, text, changes };
}

/** Saves the changes, for the owner of this computer's account only. */
export function save({ path, text, changes }: SettingsFile) {
  writeFileSync(path, changes.reduce((all, { key, to }) => withValue(all, key, to), text), { mode: 0o600 });
  // The mode above counts only for a new file.
  chmodSync(path, 0o600);
}
