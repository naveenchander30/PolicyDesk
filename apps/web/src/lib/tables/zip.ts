import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";
import { DAMAGED, OLD_OR_LOCKED, TOO_LARGE_INSIDE, UnreadableFile } from "./table";

const MOST_ENTRIES = 1000;
/** Everything that is unpacked from one file together. A tiny file can otherwise unpack to gigabytes. */
const LARGEST_CONTENT = 40 * 1024 * 1024;

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const LOCAL = 0x04034b50;

/** Opens a zip file. Each part is unpacked only when it is asked for. */
export function openZip(bytes: Uint8Array): (name: string) => string | null {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map<string, { start: number; packed: number; method: number }>();
  let left = LARGEST_CONTENT;

  try {
    let end = file.length - 22;
    while (end >= 0 && end > file.length - 22 - 0xffff && file.readUInt32LE(end) !== END) end--;
    const count = file.readUInt16LE(end + 10);
    if (file.readUInt32LE(end) !== END || count > MOST_ENTRIES) throw new UnreadableFile(DAMAGED);

    let at = file.readUInt32LE(end + 16);
    for (let i = 0; i < count; i++) {
      if (file.readUInt32LE(at) !== ENTRY) throw new UnreadableFile(DAMAGED);
      if (file.readUInt16LE(at + 8) & 1) throw new UnreadableFile(OLD_OR_LOCKED);
      const nameLength = file.readUInt16LE(at + 28);
      const local = file.readUInt32LE(at + 42);
      if (file.readUInt32LE(local) !== LOCAL) throw new UnreadableFile(DAMAGED);
      entries.set(file.toString("utf8", at + 46, at + 46 + nameLength), {
        method: file.readUInt16LE(at + 10),
        packed: file.readUInt32LE(at + 20),
        start: local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28)
      });
      at += 46 + nameLength + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
    }
  } catch (error) {
    // Reading past the end: a length in the file is wrong.
    throw error instanceof UnreadableFile ? error : new UnreadableFile(DAMAGED);
  }

  return (name) => {
    const entry = entries.get(name);
    if (!entry) return null;
    const packed = file.subarray(entry.start, entry.start + entry.packed);
    if (entry.method !== 0 && entry.method !== 8) throw new UnreadableFile(DAMAGED);
    let content: Buffer;
    try {
      // The size that the file states is not trusted. This stops at the real one.
      content = entry.method === 0 ? packed : inflateRawSync(packed, { maxOutputLength: Math.max(left, 1) });
    } catch (error) {
      const isTooLarge = (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE";
      throw new UnreadableFile(isTooLarge ? TOO_LARGE_INSIDE : DAMAGED);
    }
    left -= content.length;
    if (left < 0) throw new UnreadableFile(TOO_LARGE_INSIDE);
    return content.toString("utf8").replace(/^\ufeff/, "");
  };
}

export function writeZip(parts: [name: string, content: string][]): Uint8Array<ArrayBuffer> {
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;

  for (const [name, content] of parts) {
    const data = Buffer.from(content, "utf8");
    const packed = deflateRawSync(data);
    const title = Buffer.from(name, "utf8");
    // Version, flags (names in UTF-8), method, time, date (1 January 1980), checksum, sizes, name length, no extras.
    const facts = Buffer.alloc(26);
    facts.writeUInt16LE(20, 0);
    facts.writeUInt16LE(0x0800, 2);
    facts.writeUInt16LE(8, 4);
    facts.writeUInt16LE(0x21, 8);
    facts.writeUInt32LE(crc32(data), 10);
    facts.writeUInt32LE(packed.length, 14);
    facts.writeUInt32LE(data.length, 18);
    facts.writeUInt16LE(title.length, 22);

    const local = Buffer.alloc(4);
    local.writeUInt32LE(LOCAL);
    files.push(local, facts, title, packed);

    const start = Buffer.alloc(6);
    start.writeUInt32LE(ENTRY);
    start.writeUInt16LE(20, 4);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(offset, 10);
    directory.push(start, facts, rest, title);
    offset += 30 + title.length + packed.length;
  }

  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...files, ...directory, end]));
}
