import { cut } from "@/lib/text";

type FileType = {
  mime: string;
  extension: string;
  /** The browser may show or play it. Everything else is only downloaded. */
  isShown?: boolean;
  starts: (bytes: Uint8Array) => boolean;
};

const startsWith = (...start: number[]) => (bytes: Uint8Array) => start.every((byte, i) => bytes[i] === byte);
const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
const isZip = startsWith(0x50, 0x4b, 0x03, 0x04);
const isOldOffice = startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
const OFFICE = "application/vnd.openxmlformats-officedocument";

// Only what an agent needs, and only what cannot run code in a browser. HTML and
// SVG are missing on purpose.
const FILE_TYPES: FileType[] = [
  { mime: "image/jpeg", extension: "jpg", isShown: true, starts: startsWith(0xff, 0xd8, 0xff) },
  { mime: "image/png", extension: "png", isShown: true, starts: startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) },
  { mime: "image/webp", extension: "webp", isShown: true, starts: (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP" },
  { mime: "audio/ogg", extension: "ogg", isShown: true, starts: (b) => ascii(b, 0, 4) === "OggS" },
  { mime: "audio/mpeg", extension: "mp3", isShown: true, starts: (b) => ascii(b, 0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) },
  { mime: "audio/mp4", extension: "m4a", isShown: true, starts: (b) => ascii(b, 4, 8) === "ftyp" },
  { mime: "audio/aac", extension: "aac", isShown: true, starts: (b) => b[0] === 0xff && (b[1] & 0xf0) === 0xf0 },
  { mime: "audio/amr", extension: "amr", starts: (b) => ascii(b, 0, 5) === "#!AMR" },
  { mime: "application/pdf", extension: "pdf", starts: (b) => ascii(b, 0, 5) === "%PDF-" },
  { mime: `${OFFICE}.wordprocessingml.document`, extension: "docx", starts: isZip },
  { mime: `${OFFICE}.spreadsheetml.sheet`, extension: "xlsx", starts: isZip },
  { mime: "application/msword", extension: "doc", starts: isOldOffice },
  { mime: "application/vnd.ms-excel", extension: "xls", starts: isOldOffice }
];

export const WRONG_TYPE = "PolicyDesk does not open this kind of file. Ask the client for a picture or a PDF.";

export function fileTypeOf(mime: string | null | undefined): FileType | undefined {
  return FILE_TYPES.find((type) => type.mime === mime);
}

/** True when the content is what the message said it is. Neither the name nor the announced type is trusted alone. */
export function isGenuine(mime: string, bytes: Uint8Array): boolean {
  return fileTypeOf(mime)?.starts(bytes) ?? false;
}

/** A harmless name with the ending that belongs to the real type. */
export function safeFileName(name: string | null | undefined, mime: string): string {
  const plain = (name ?? "")
    .replace(/\.[^.]*$/, "")
    .replace(/[^\p{L}\p{M}\p{N} _-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const base = cut(plain, 80);
  return `${base || "file"}.${fileTypeOf(mime)?.extension ?? "bin"}`;
}

/** Keeps the browser from running or guessing anything, whatever is in the file. */
export function fileHeaders(name: string | null | undefined, mime: string): Record<string, string> {
  const fileName = safeFileName(name, mime);
  const plain = fileName.replace(/[^\x20-\x7e]/g, "_");
  const way = fileTypeOf(mime)?.isShown ? "inline" : "attachment";
  return {
    "Content-Type": mime,
    "Content-Disposition": `${way}; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "private, no-store"
  };
}
