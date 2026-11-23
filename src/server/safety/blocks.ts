import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import type { CurrentUser } from "@/server/auth/guards";

/** Prisma filter for a user who has not blocked `viewerId` and isn't blocked by them. */
export function notBlockedWith(viewerId: string): Prisma.UserWhereInput {
  return { blocksMade: { none: { blockedId: viewerId } }, blockedBy: { none: { blockerId: viewerId } } };
}

export async function isBlockedEitherWay(a: string, b: string): Promise<boolean> {
  const n = await db.block.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } });
  return n > 0;
}

export async function blockUser(user: CurrentUser, targetId: string): Promise<Result> {
  if (targetId === user.id) return err("You can't block yourself.");
  const target = await db.user.findUnique({ where: { id: targetId }, select: { id: true } });
  if (!target) return err("User not found.");
  await db.block.upsert({ where: { blockerId_blockedId: { blockerId: user.id, blockedId: targetId } }, create: { blockerId: user.id, blockedId: targetId }, update: {} });
  // Blocking also removes their services from your saved list.
  await db.savedListing.deleteMany({ where: { userId: user.id, listing: { providerId: targetId } } });
  return ok();
}

export async function unblockUser(user: CurrentUser, targetId: string): Promise<Result> {
  await db.block.deleteMany({ where: { blockerId: user.id, blockedId: targetId } });
  return ok();
}

export function blockedUsers(user: CurrentUser) {
  return db.block.findMany({
    where: { blockerId: user.id },
    orderBy: { createdAt: "desc" },
    select: { blocked: { select: { id: true, firstName: true, lastInitial: true, avatarHue: true } } },
  });
}

export async function hasBlocked(user: CurrentUser, targetId: string) {
  return !!(await db.block.findUnique({ where: { blockerId_blockedId: { blockerId: user.id, blockedId: targetId } }, select: { blockerId: true } }));
}
