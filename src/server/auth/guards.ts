import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readSessionUserId } from "./session";

export const getCurrentUser = cache(async () => {
  const userId = await readSessionUserId();
  if (!userId) return null;
  const user = await db.user.findUnique({
    where: { id: userId },
    include: { campus: true, verifiedCampus: true },
  });
  if (!user || user.status !== "ACTIVE") return null;
  return user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
export type VerifiedStudent = CurrentUser & {
  studentVerifiedAt: Date;
  verifiedCampusId: string;
  verifiedCampus: NonNullable<CurrentUser["verifiedCampus"]>;
};

/**
 * A verified student confirmed a code sent to an approved email domain of the
 * campus they are verified at (or an admin approved a manual review for that
 * campus). This is the gate for requesting services and for offering them.
 */
export function isVerifiedStudent(user: CurrentUser | null): user is VerifiedStudent {
  return !!user && user.status === "ACTIVE" && !!user.studentVerifiedAt && !!user.verifiedCampusId && !!user.verifiedCampus;
}

const q = (next?: string) => (next ? `?next=${encodeURIComponent(next)}` : "");

/** Signed in, or sent to sign-in (email code) and then back to `next`. */
export async function requireUser(next?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/welcome" + q(next));
  return user;
}

/** Verified student, or sent to verify their school email (Settings) and then back. */
export async function requireVerifiedStudent(next?: string): Promise<VerifiedStudent> {
  const user = await requireUser(next);
  if (!isVerifiedStudent(user)) redirect("/profile/settings" + q(next) + (next ? "&" : "?") + "verify=1#verify");
  return user;
}

/** Admin console guard. Non-admins get a 404 so the console isn't discoverable. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user?.isAdmin) notFound();
  return user;
}

/** Only allow same-site relative redirects from a `next` param. */
export function safeNext(next: unknown): string | null {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : null;
}
