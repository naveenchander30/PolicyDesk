/**
 * The beginning of a text. An emoji counts as two characters, and half of one is
 * something no database accepts, so it is left out when it does not fit.
 */
export function cut(text: string, longest: number): string {
  return text.slice(0, longest).replace(/[\ud800-\udbff]$/, "").toWellFormed();
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}
