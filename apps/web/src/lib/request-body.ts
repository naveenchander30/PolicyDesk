// The largest one is a list of clients to remind, which stays far below this.
const LARGEST_JSON = 1024 * 1024;

/** Reads a request up to a size. Null when it is larger, so that nobody can fill the server's memory. */
export async function readBody(request: Request, largest: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length")) > largest) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of (request.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > largest) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** The JSON of a request. Null when it is none, is too large or did not arrive completely. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- like request.json(): each route checks what it uses
export async function readJson(request: Request, largest = LARGEST_JSON): Promise<any> {
  try {
    const body = await readBody(request, largest);
    return body && JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}
