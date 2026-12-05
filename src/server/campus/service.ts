import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import type { CurrentUser } from "@/server/auth/guards";

// Guests pick a school with a cookie; signed-in users store it on their profile.
export const CAMPUS_COOKIE = "servedu_campus";

export function listCampuses() {
  return db.campus.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, slug: true, name: true, shortName: true, city: true, imageKey: true, colorPrimary: true, colorAccent: true, domains: { select: { domain: true } } },
  });
}
export type CampusOption = Awaited<ReturnType<typeof listCampuses>>[number];

/**
 * The campus whose services the viewer sees. A verified student always browses
 * their verified campus; otherwise it's the school they picked.
 */
export async function getBrowsingCampus(user: CurrentUser | null) {
  if (user?.verifiedCampus) return user.verifiedCampus;
  if (user?.campus) return user.campus;
  const slug = (await cookies()).get(CAMPUS_COOKIE)?.value;
  if (!slug) return null;
  return db.campus.findFirst({ where: { slug, active: true } });
}

/**
 * Switch school. Verification belongs to one school, so switching away from the
 * verified campus clears it; the student re-verifies with the new school's email.
 * Their listings stop showing automatically (the feed requires the provider to be
 * verified at the listing's campus).
 */
export async function chooseCampus(user: CurrentUser | null, campusId: string): Promise<Result<{ clearedVerification: boolean }>> {
  const campus = await db.campus.findFirst({ where: { id: campusId, active: true } });
  if (!campus) return err("Pick a school from the list.");

  (await cookies()).set(CAMPUS_COOKIE, campus.slug, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  if (!user) return ok({ clearedVerification: false });

  const clear = !!user.verifiedCampusId && user.verifiedCampusId !== campus.id;
  await db.$transaction([
    db.user.update({
      where: { id: user.id },
      data: {
        campusId: campus.id,
        ...(clear && { schoolEmail: null, studentVerifiedAt: null, studentVerificationMethod: null, verifiedCampusId: null }),
      },
    }),
    // A manual review is for one school; switching withdraws it.
    db.manualVerificationRequest.updateMany({ where: { userId: user.id, status: "PENDING", campusId: { not: campus.id } }, data: { status: "WITHDRAWN" } }),
  ]);
  return ok({ clearedVerification: clear });
}

/** On sign-up/sign-in, carry over the school a guest already picked. */
export async function adoptGuestCampus(userId: string) {
  const slug = (await cookies()).get(CAMPUS_COOKIE)?.value;
  if (!slug) return;
  const campus = await db.campus.findFirst({ where: { slug, active: true } });
  if (campus) await db.user.updateMany({ where: { id: userId, campusId: null }, data: { campusId: campus.id } });
}
