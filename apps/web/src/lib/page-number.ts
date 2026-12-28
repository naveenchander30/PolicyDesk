/** Reads a page from the address. Anything that is not a page number means the first one. */
export function pageNumber(text: string | string[] | undefined): number {
  return Math.max(1, Math.trunc(Number(text)) || 1);
}
