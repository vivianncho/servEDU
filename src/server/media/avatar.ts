import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import type { CurrentUser } from "@/server/auth/guards";
import { limitFor, waitText } from "@/server/rate-limit";
import { getStorage } from "@/server/storage";
import { sniff } from "./sniff";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

/** Set (replace) the user's profile photo. JPEG/PNG/WebP only, ≤ 5 MB. */
export async function setAvatar(user: CurrentUser, file: File): Promise<Result<{ key: string }>> {
  const lim = limitFor("upload", user.id);
  if (!lim.ok) return err(`Too many uploads. Try again in ${waitText(lim.retryAfterSec)}.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const t = sniff(bytes);
  if ("error" in t) return err(t.error);
  if (t.kind !== "IMAGE" || t.ext === "gif") return err("Use a JPEG, PNG or WebP photo.");
  if (bytes.length > MAX_AVATAR_BYTES) return err("Photos can be up to 5 MB.");
  const key = `avatars/${user.id.toLowerCase()}/${randomBytes(12).toString("base64url")}.${t.ext}`;
  const storage = getStorage();
  await storage.put(key, bytes);
  const old = user.avatarKey;
  await db.user.update({ where: { id: user.id }, data: { avatarKey: key } });
  if (old) await storage.remove(old).catch(() => {});
  return ok({ key });
}

export async function removeAvatar(user: CurrentUser): Promise<Result> {
  if (!user.avatarKey) return ok();
  await db.user.update({ where: { id: user.id }, data: { avatarKey: null } });
  await getStorage().remove(user.avatarKey).catch(() => {});
  return ok();
}
