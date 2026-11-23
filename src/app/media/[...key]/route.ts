import { KEY_RE, getStorage } from "@/server/storage";

export const runtime = "nodejs";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", webm: "video/webm" };

/**
 * Serves uploaded media. Keys are random and immutable, so responses cache
 * forever. Supports Range requests (required for video seeking, and by Safari
 * to play video at all).
 */
export async function GET(req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join("/");
  if (!KEY_RE.test(key)) return new Response("Not found", { status: 404 });
  const type = TYPES[key.split(".").pop()!];
  const storage = getStorage();

  const headers: Record<string, string> = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };

  const range = req.headers.get("range");
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (m) {
    const size = await storage.size(key);
    if (size === null) return new Response("Not found", { status: 404 });
    let start: number, end: number;
    if (m[1] === "") {
      // Suffix range: last N bytes.
      start = Math.max(0, size - Number(m[2]));
      end = size - 1;
    } else {
      start = Number(m[1]);
      end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    }
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const file = await storage.read(key, { start, end });
    if (!file) return new Response("Not found", { status: 404 });
    return new Response(file.body, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${file.start}-${file.end}/${file.size}`, "Content-Length": String(file.end - file.start + 1) },
    });
  }

  const file = await storage.read(key);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(file.body, { headers: { ...headers, "Content-Length": String(file.size) } });
}
