// Pure file-type detection from magic bytes. The browser-supplied MIME type and
// file name are never trusted.

export type Sniffed = { kind: "IMAGE" | "VIDEO"; mime: string; ext: "jpg" | "png" | "webp" | "gif" | "mp4" | "webm" };
export type SniffResult = Sniffed | { error: string };

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "mif1", "msf1", "avif", "avis"]);

export function sniff(b: Uint8Array): SniffResult {
  if (b.length < 12) return { error: "That file is empty or too small." };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: "IMAGE", mime: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && ascii(b, 1, 4) === "PNG") return { kind: "IMAGE", mime: "image/png", ext: "png" };
  if (ascii(b, 0, 4) === "GIF8") return { kind: "IMAGE", mime: "image/gif", ext: "gif" };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return { kind: "IMAGE", mime: "image/webp", ext: "webp" };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { kind: "VIDEO", mime: "video/webm", ext: "webm" };
  if (ascii(b, 4, 8) === "ftyp") {
    const brand = ascii(b, 8, 12).trim();
    if (HEIF_BRANDS.has(brand)) return { error: "HEIC/AVIF photos aren't supported yet. Export as JPEG (on iPhone: Settings → Camera → Formats → Most Compatible)." };
    // MP4 and QuickTime (.mov from phones). Served as video/mp4, which browsers
    // play for the common H.264/HEVC-in-MOV case.
    return { kind: "VIDEO", mime: "video/mp4", ext: "mp4" };
  }
  return { error: "Use a JPEG, PNG, WebP or GIF photo, or an MP4, MOV or WebM video." };
}

export const MAX_MEDIA_PER_LISTING = 8;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 75 * 1024 * 1024;
export const MAX_POSTER_BYTES = 2 * 1024 * 1024;

export function sizeError(kind: Sniffed["kind"], bytes: number): string | null {
  const max = kind === "IMAGE" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  return bytes > max ? `${kind === "IMAGE" ? "Photos" : "Videos"} can be up to ${max / 1024 / 1024} MB.` : null;
}
