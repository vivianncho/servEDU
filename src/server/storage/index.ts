// File storage behind one interface. Dev (and single-server deployments) use the
// local disk adapter; swap in an object-store adapter (S3 / R2 / Supabase) for
// multi-instance hosting by implementing the same four methods.
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

export interface Storage {
  put(key: string, data: Uint8Array): Promise<void>;
  /** Returns the full size and a stream of [start, end] (inclusive). */
  read(key: string, range?: { start: number; end?: number }): Promise<{ size: number; start: number; end: number; body: ReadableStream } | null>;
  size(key: string): Promise<number | null>;
  remove(key: string): Promise<void>;
}

/** Keys look like "listings/<id>/<random>.<ext>"; nothing else is ever read or written. */
export const KEY_RE = /^[a-z]+\/[a-z0-9]+\/[A-Za-z0-9_-]+\.(jpg|png|webp|gif|mp4|webm)$/;

function localStorage(root: string): Storage {
  const resolve = (key: string) => {
    if (!KEY_RE.test(key)) throw new Error("Invalid storage key");
    const full = path.resolve(root, key);
    if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error("Invalid storage key");
    return full;
  };
  return {
    async put(key, data) {
      const full = resolve(key);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, data);
    },
    async size(key) {
      try {
        return (await stat(resolve(key))).size;
      } catch {
        return null;
      }
    },
    async read(key, range) {
      const full = resolve(key);
      let size: number;
      try {
        size = (await stat(full)).size;
      } catch {
        return null;
      }
      const start = Math.min(range?.start ?? 0, Math.max(size - 1, 0));
      const end = Math.min(range?.end ?? size - 1, size - 1);
      const body = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream;
      return { size, start, end, body };
    },
    async remove(key) {
      await rm(resolve(key), { force: true });
    },
  };
}

let instance: Storage | null = null;
export function getStorage(): Storage {
  const provider = process.env.STORAGE_PROVIDER ?? "local";
  if (provider !== "local") throw new Error(`STORAGE_PROVIDER "${provider}" has no adapter yet. Use "local".`);
  return (instance ??= localStorage(path.resolve(process.env.UPLOAD_DIR ?? "uploads")));
}


