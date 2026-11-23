import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { toMediaView } from "@/lib/media";
import { err, ok, type Result } from "@/lib/result";
import type { MediaView } from "@/lib/types";
import type { CurrentUser } from "@/server/auth/guards";
import { moderationAfterEdit } from "@/server/listings/moderation";
import { limitFor, waitText } from "@/server/rate-limit";
import { getStorage } from "@/server/storage";
import { MAX_MEDIA_PER_LISTING, MAX_POSTER_BYTES, sizeError, sniff } from "./sniff";

const dim = (n: unknown) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v > 0 && v < 20_000 ? v : null;
};

/** Add a photo or video to the provider's own listing. */
export async function addListingMedia(
  user: CurrentUser,
  listingId: string,
  input: { file: File; poster?: File | null; width?: unknown; height?: unknown },
): Promise<Result<{ media: MediaView }>> {
  const lim = limitFor("upload", user.id);
  if (!lim.ok) return err(`Too many uploads. Try again in ${waitText(lim.retryAfterSec)}.`);

  const listing = await db.listing.findFirst({
    where: { id: listingId, providerId: user.id, status: { not: "DEACTIVATED" } },
    select: { id: true, _count: { select: { media: true } } },
  });
  if (!listing) return err("Listing not found.");
  if (listing._count.media >= MAX_MEDIA_PER_LISTING) return err(`A service can have up to ${MAX_MEDIA_PER_LISTING} photos and videos.`);

  const bytes = new Uint8Array(await input.file.arrayBuffer());
  const type = sniff(bytes);
  if ("error" in type) return err(type.error);
  const tooBig = sizeError(type.kind, bytes.length);
  if (tooBig) return err(tooBig);

  let posterBytes: Uint8Array | null = null;
  let posterExt: string | null = null;
  if (type.kind === "VIDEO" && input.poster && input.poster.size > 0 && input.poster.size <= MAX_POSTER_BYTES) {
    const pb = new Uint8Array(await input.poster.arrayBuffer());
    const pt = sniff(pb);
    if (!("error" in pt) && pt.kind === "IMAGE" && pt.ext !== "gif") {
      posterBytes = pb;
      posterExt = pt.ext;
    }
  }

  const storage = getStorage();
  const id = () => randomBytes(12).toString("base64url");
  const key = `listings/${listing.id}/${id()}.${type.ext}`;
  const posterKey = posterBytes ? `listings/${listing.id}/${id()}.${posterExt}` : null;
  await storage.put(key, bytes);
  if (posterKey && posterBytes) await storage.put(posterKey, posterBytes);

  try {
    const last = await db.listingMedia.aggregate({ where: { listingId: listing.id }, _max: { position: true } });
    const [row] = await db.$transaction([
      db.listingMedia.create({
        data: {
          listingId: listing.id, kind: type.kind, key, mime: type.mime, bytes: bytes.length, posterKey,
          width: dim(input.width), height: dim(input.height), position: (last._max.position ?? -1) + 1,
        },
      }),
      db.listing.update({ where: { id: listing.id }, data: { moderation: moderationAfterEdit() } }),
    ]);
    return ok({ media: toMediaView(row) });
  } catch (e) {
    await Promise.all([storage.remove(key), posterKey && storage.remove(posterKey)]);
    throw e;
  }
}

async function ownMedia(user: CurrentUser, mediaId: string) {
  return db.listingMedia.findFirst({ where: { id: mediaId, listing: { providerId: user.id } } });
}

export async function removeListingMedia(user: CurrentUser, mediaId: string): Promise<Result> {
  const m = await ownMedia(user, mediaId);
  if (!m) return err("Not found.");
  await db.listingMedia.delete({ where: { id: m.id } });
  const storage = getStorage();
  await Promise.all([storage.remove(m.key), m.posterKey && storage.remove(m.posterKey)]);
  return ok();
}

/** Reorder: move one item earlier/later, or make it the cover (first). */
export async function moveListingMedia(user: CurrentUser, mediaId: string, to: "up" | "down" | "first"): Promise<Result> {
  const m = await ownMedia(user, mediaId);
  if (!m) return err("Not found.");
  const all = await db.listingMedia.findMany({ where: { listingId: m.listingId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const ids = all.map((x) => x.id);
  const i = ids.indexOf(m.id);
  const j = to === "first" ? 0 : to === "up" ? Math.max(0, i - 1) : Math.min(ids.length - 1, i + 1);
  ids.splice(i, 1);
  ids.splice(j, 0, m.id);
  await db.$transaction(ids.map((id, position) => db.listingMedia.update({ where: { id }, data: { position } })));
  return ok();
}

/** Remove every stored file for a listing's media (used by the dev seed / cleanup). */
export async function deleteMediaFiles(rows: { key: string; posterKey: string | null }[]) {
  const s = getStorage();
  await Promise.all(rows.flatMap((r) => [s.remove(r.key), r.posterKey ? s.remove(r.posterKey) : null]));
}
