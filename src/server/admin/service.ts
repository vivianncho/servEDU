// Admin console operations. Every change writes a ModerationAction (audit log)
// in the same transaction as the change itself.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import type { CurrentUser } from "@/server/auth/guards";
import { normalizeDomain, schoolDomainError } from "@/server/campus/domains";
import { notifyUser } from "@/server/email/notify";

const log = (admin: CurrentUser, action: string, targetType: string, targetId: string, note = "") =>
  db.moderationAction.create({ data: { adminId: admin.id, action, targetType, targetId, note: note.slice(0, 500) } });

export async function adminCounts() {
  const [manual, reports, listings, suspended, payments] = await Promise.all([
    db.manualVerificationRequest.count({ where: { status: "PENDING" } }),
    db.report.count({ where: { status: "OPEN" } }),
    db.listing.count({ where: { moderation: "PENDING", status: { not: "DEACTIVATED" } } }),
    db.user.count({ where: { status: "SUSPENDED" } }),
    db.payment.count({ where: { status: { in: ["DISPUTED", "RELEASING", "REFUNDING"] } } }),
  ]);
  return { manual, reports, listings, suspended, payments };
}

// ---------------------------------------------------------------- manual review

export function manualQueue() {
  return db.manualVerificationRequest.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: {
      user: { select: { id: true, firstName: true, lastInitial: true, email: true, emailVerifiedAt: true, campusId: true, createdAt: true } },
      campus: { select: { name: true, shortName: true, domains: { select: { domain: true } } } },
    },
  });
}

export function recentManualDecisions() {
  return db.manualVerificationRequest.findMany({
    where: { status: { in: ["APPROVED", "REJECTED"] } },
    orderBy: { decidedAt: "desc" },
    take: 15,
    include: { user: { select: { firstName: true, email: true } }, campus: { select: { shortName: true } } },
  });
}

export async function decideManualReview(admin: CurrentUser, requestId: string, decision: "APPROVE" | "REJECT", rawNote: string): Promise<Result> {
  const note = rawNote.trim();
  const req = await db.manualVerificationRequest.findFirst({ where: { id: requestId, status: "PENDING" }, include: { user: true, campus: true } });
  if (!req) return err("That request was already handled.");

  if (decision === "REJECT") {
    if (note.length < 5) return err("Add a short reason. The student sees it.");
    await db.$transaction([
      db.manualVerificationRequest.update({ where: { id: req.id }, data: { status: "REJECTED", decisionNote: note, decidedById: admin.id, decidedAt: new Date() } }),
      log(admin, "REJECT_MANUAL_REVIEW", "USER", req.userId, note),
    ]);
    await notifyUser(req.userId, "Your ServEDU student review", [`We couldn't confirm you're a student at ${req.campus.name}.`, `Reason: ${note}`, "You can update your request from your profile."], "/profile/settings#verify");
    return ok();
  }

  if (req.user.status !== "ACTIVE") return err("This account is suspended.");
  if (req.user.campusId !== req.campusId) {
    await db.manualVerificationRequest.update({ where: { id: req.id }, data: { status: "WITHDRAWN" } });
    return err("The student switched schools, so this request was withdrawn.");
  }
  await db.$transaction([
    db.manualVerificationRequest.update({ where: { id: req.id }, data: { status: "APPROVED", decisionNote: note, decidedById: admin.id, decidedAt: new Date() } }),
    db.user.update({
      where: { id: req.userId },
      data: { studentVerifiedAt: new Date(), studentVerificationMethod: "MANUAL_REVIEW", verifiedCampusId: req.campusId, schoolEmail: null },
    }),
    log(admin, "APPROVE_MANUAL_REVIEW", "USER", req.userId, note),
  ]);
  await notifyUser(req.userId, "You're verified on ServEDU", [`Your student status at ${req.campus.name} was reviewed and approved. You can now request and offer services.`], "/discover");
  return ok();
}

// ---------------------------------------------------------------- reports

export type ReportTargetPreview = {
  label: string;
  detail: string;
  /** The account responsible for the content (for "suspend"). */
  userId: string | null;
  userStatus: string | null;
  href: string | null;
  listing?: { id: string; moderation: string };
  review?: { id: string; hidden: boolean };
};

export async function reportQueue(status: "OPEN" | "CLOSED") {
  const reports = await db.report.findMany({
    where: status === "OPEN" ? { status: "OPEN" } : { status: { in: ["RESOLVED", "DISMISSED"] } },
    orderBy: { createdAt: status === "OPEN" ? "asc" : "desc" },
    take: 50,
    include: { reporter: { select: { id: true, firstName: true, email: true } } },
  });
  const ids = (t: string) => reports.filter((r) => r.targetType === t).map((r) => r.targetId);
  const [users, listings, messages, reviews] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids("USER") } }, select: { id: true, firstName: true, lastInitial: true, email: true, status: true, bio: true } }),
    db.listing.findMany({ where: { id: { in: ids("LISTING") } }, select: { id: true, title: true, short: true, moderation: true, provider: { select: { id: true, firstName: true, email: true, status: true } } } }),
    db.message.findMany({ where: { id: { in: ids("MESSAGE") } }, select: { id: true, body: true, bookingId: true, sender: { select: { id: true, firstName: true, email: true, status: true } } } }),
    db.review.findMany({ where: { id: { in: ids("REVIEW") } }, select: { id: true, body: true, rating: true, hidden: true, author: { select: { id: true, firstName: true, email: true, status: true } }, booking: { select: { listing: { select: { id: true, title: true } } } } } }),
  ]);
  const preview = new Map<string, ReportTargetPreview>();
  for (const u of users) preview.set("USER" + u.id, { label: `${u.firstName} ${u.lastInitial} (${u.email})`, detail: u.bio, userId: u.id, userStatus: u.status, href: null });
  for (const l of listings) preview.set("LISTING" + l.id, { label: `Listing “${l.title}” by ${l.provider.firstName} (${l.provider.email})`, detail: l.short, userId: l.provider.id, userStatus: l.provider.status, href: `/listing/${l.id}`, listing: { id: l.id, moderation: l.moderation } });
  for (const m of messages) preview.set("MESSAGE" + m.id, { label: `Message from ${m.sender.firstName} (${m.sender.email})`, detail: m.body, userId: m.sender.id, userStatus: m.sender.status, href: null });
  for (const r of reviews) preview.set("REVIEW" + r.id, { label: `${r.rating}★ review by ${r.author.firstName} on “${r.booking.listing.title}”`, detail: r.body, userId: r.author.id, userStatus: r.author.status, href: `/listing/${r.booking.listing.id}`, review: { id: r.id, hidden: r.hidden } });
  return reports.map((r) => ({ ...r, target: preview.get(r.targetType + r.targetId) ?? null }));
}

export async function resolveReport(admin: CurrentUser, reportId: string, outcome: "RESOLVED" | "DISMISSED", note: string): Promise<Result> {
  const r = await db.report.updateMany({
    where: { id: reportId, status: "OPEN" },
    data: { status: outcome, resolution: note.trim().slice(0, 500), resolvedById: admin.id, resolvedAt: new Date() },
  });
  if (!r.count) return err("That report was already handled.");
  await log(admin, outcome === "RESOLVED" ? "RESOLVE_REPORT" : "DISMISS_REPORT", "REPORT", reportId, note);
  return ok();
}

// ---------------------------------------------------------------- listings

export function listingQueue() {
  return db.listing.findMany({
    where: { moderation: { in: ["PENDING", "REJECTED"] }, status: { not: "DEACTIVATED" } },
    orderBy: [{ moderation: "asc" }, { updatedAt: "asc" }],
    take: 50,
    include: {
      provider: { select: { id: true, firstName: true, email: true } },
      campus: { select: { shortName: true } },
      media: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
    },
  });
}

export async function moderateListing(admin: CurrentUser, listingId: string, decision: "APPROVED" | "REJECTED", rawNote: string): Promise<Result> {
  const note = rawNote.trim();
  if (decision === "REJECTED" && note.length < 5) return err("Add a short reason. The provider sees it.");
  const l = await db.listing.findUnique({ where: { id: listingId }, select: { id: true, title: true, providerId: true } });
  if (!l) return err("Listing not found.");
  await db.$transaction([
    db.listing.update({ where: { id: l.id }, data: { moderation: decision, moderationNote: decision === "REJECTED" ? note : "" } }),
    log(admin, decision === "APPROVED" ? "APPROVE_LISTING" : "REJECT_LISTING", "LISTING", l.id, note),
  ]);
  await notifyUser(
    l.providerId,
    decision === "APPROVED" ? `“${l.title}” is live` : `“${l.title}” needs changes`,
    decision === "APPROVED" ? ["Your service was approved and now shows to students at your school."] : [`Your service was hidden by a moderator: ${note}`, "Edit it and it will be reviewed again."],
    `/listing/${l.id}`,
  );
  return ok();
}

// ---------------------------------------------------------------- reviews

export async function setReviewHidden(admin: CurrentUser, reviewId: string, hidden: boolean, note: string): Promise<Result> {
  const r = await db.review.updateMany({ where: { id: reviewId }, data: { hidden } });
  if (!r.count) return err("Review not found.");
  await log(admin, hidden ? "HIDE_REVIEW" : "UNHIDE_REVIEW", "REVIEW", reviewId, note);
  return ok();
}

// ---------------------------------------------------------------- users

export function searchUsers(q: string) {
  const term = q.trim();
  const where: Prisma.UserWhereInput = term
    ? { OR: [{ email: { contains: term.toLowerCase() } }, { schoolEmail: { contains: term.toLowerCase() } }, { firstName: { contains: term } }] }
    : { status: "SUSPENDED" };
  return db.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      id: true, firstName: true, lastInitial: true, email: true, schoolEmail: true, status: true, isAdmin: true, createdAt: true,
      studentVerificationMethod: true, verifiedCampus: { select: { shortName: true } }, campus: { select: { shortName: true } },
      _count: { select: { listings: true, bookingsMade: true } },
    },
  });
}

export async function setUserStatus(admin: CurrentUser, userId: string, status: "ACTIVE" | "SUSPENDED", rawNote: string): Promise<Result> {
  const note = rawNote.trim();
  if (userId === admin.id) return err("You can't change your own account status.");
  const u = await db.user.findUnique({ where: { id: userId }, select: { id: true, isAdmin: true } });
  if (!u) return err("User not found.");
  if (u.isAdmin && status === "SUSPENDED") return err("Remove admin access before suspending an admin.");
  if (status === "SUSPENDED" && note.length < 5) return err("Add a short reason for the audit log.");
  await db.$transaction([
    db.user.update({ where: { id: u.id }, data: { status } }),
    // Suspension signs them out everywhere. Their listings disappear via visibleAt.
    ...(status === "SUSPENDED" ? [db.session.deleteMany({ where: { userId: u.id } })] : []),
    log(admin, status === "SUSPENDED" ? "SUSPEND_USER" : "REINSTATE_USER", "USER", u.id, note),
  ]);
  return ok();
}

// ---------------------------------------------------------------- schools

export function campusesWithDomains() {
  return db.campus.findMany({
    orderBy: { name: "asc" },
    include: { domains: { orderBy: { domain: "asc" } }, _count: { select: { verified: true, listings: true } } },
  });
}

const timezones = new Set(Intl.supportedValuesOf("timeZone"));
const campusInput = z.object({
  name: z.string().trim().min(3, "Enter the school's full name.").max(100),
  shortName: z.string().trim().min(2, "Enter a short name.").max(30),
  timezone: z.string().refine((tz) => timezones.has(tz), "Pick a valid timezone."),
  domain: z.string().transform(normalizeDomain),
  colorPrimary: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a primary color.").default("#173e78"),
  colorAccent: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick an accent color.").default("#f5bb38"),
});

export async function addCampus(admin: CurrentUser, input: unknown): Promise<Result> {
  const parsed = campusInput.safeParse(input);
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Check the form.");
  const v = parsed.data;
  const bad = schoolDomainError(v.domain);
  if (bad) return err(bad);
  if (await db.campusDomain.findUnique({ where: { domain: v.domain } })) return err("That domain already belongs to a school.");
  const base = v.shortName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "school";
  let slug = base;
  for (let n = 2; await db.campus.findUnique({ where: { slug } }); n++) slug = `${base}-${n}`;
  const c = await db.campus.create({ data: { name: v.name, shortName: v.shortName, timezone: v.timezone, colorPrimary: v.colorPrimary.toLowerCase(), colorAccent: v.colorAccent.toLowerCase(), slug, domains: { create: [{ domain: v.domain }] } } });
  await log(admin, "ADD_CAMPUS", "CAMPUS", c.id, `${v.name} (@${v.domain})`);
  return ok();
}

/** School colors: the app theme for everyone browsing this school. */
export async function setCampusColors(admin: CurrentUser, campusId: string, primary: string, accent: string): Promise<Result> {
  const hex = /^#[0-9a-fA-F]{6}$/;
  if (!hex.test(primary) || !hex.test(accent)) return err("Pick both colors.");
  const r = await db.campus.updateMany({ where: { id: campusId }, data: { colorPrimary: primary.toLowerCase(), colorAccent: accent.toLowerCase() } });
  if (!r.count) return err("School not found.");
  await log(admin, "SET_CAMPUS_COLORS", "CAMPUS", campusId, `${primary} / ${accent}`);
  return ok();
}

export async function addDomain(admin: CurrentUser, campusId: string, raw: string): Promise<Result> {
  const domain = normalizeDomain(raw);
  const bad = schoolDomainError(domain);
  if (bad) return err(bad);
  if (!(await db.campus.findUnique({ where: { id: campusId } }))) return err("School not found.");
  if (await db.campusDomain.findUnique({ where: { domain } })) return err("That domain already belongs to a school.");
  await db.$transaction([db.campusDomain.create({ data: { domain, campusId } }), log(admin, "ADD_DOMAIN", "CAMPUS", campusId, domain)]);
  return ok();
}

/** Removing a domain stops new verifications with it; existing verified students keep their status. */
export async function removeDomain(admin: CurrentUser, domainId: string): Promise<Result> {
  const d = await db.campusDomain.findUnique({ where: { id: domainId } });
  if (!d) return err("Domain not found.");
  await db.$transaction([db.campusDomain.delete({ where: { id: d.id } }), log(admin, "REMOVE_DOMAIN", "CAMPUS", d.campusId, d.domain)]);
  return ok();
}

export async function setCampusActive(admin: CurrentUser, campusId: string, active: boolean): Promise<Result> {
  const r = await db.campus.updateMany({ where: { id: campusId }, data: { active } });
  if (!r.count) return err("School not found.");
  await log(admin, active ? "ACTIVATE_CAMPUS" : "DEACTIVATE_CAMPUS", "CAMPUS", campusId);
  return ok();
}

// ---------------------------------------------------------------- audit log

export function auditLog() {
  return db.moderationAction.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { admin: { select: { firstName: true, email: true } } } });
}

/** Email log for the admin console: newest first, optionally filtered by recipient. */
export async function emailLog(q?: string) {
  const to = q?.trim().toLowerCase();
  const where = to ? { to: { contains: to } } : {};
  const [rows, sent, failed, users, verified] = await Promise.all([
    db.emailLog.findMany({ where, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, to: true, kind: true, subject: true, status: true, provider: true, error: true, createdAt: true } }),
    db.emailLog.count({ where: { status: "SENT" } }),
    db.emailLog.count({ where: { status: "FAILED" } }),
    db.user.count(),
    db.user.count({ where: { studentVerifiedAt: { not: null }, studentVerificationMethod: "SCHOOL_EMAIL" } }),
  ]);
  return { rows, sent, failed, users, verified };
}

// ---------------------------------------------------------------- metrics

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);

/** Funnel and marketplace health numbers for the admin Metrics page, all computed from existing records. */
export async function marketplaceMetrics() {
  const [
    signups, onboarded, verified, providers, listingsLive, listingsAll,
    bookings, accepted, completed, customers, repeatCustomers, reviews, ratingAvg, released,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { onboardedAt: { not: null } } }),
    db.user.count({ where: { studentVerifiedAt: { not: null } } }),
    db.user.count({ where: { listings: { some: {} } } }),
    db.listing.count({ where: { status: "ACTIVE", moderation: "APPROVED" } }),
    db.listing.count(),
    db.booking.count(),
    db.booking.count({ where: { status: { in: ["ACCEPTED", "COMPLETED"] } } }),
    db.booking.count({ where: { status: "COMPLETED" } }),
    db.user.count({ where: { bookingsMade: { some: {} } } }),
    db.booking.groupBy({ by: ["customerId"], _count: { _all: true } }).then((g) => g.filter((x) => x._count._all >= 2).length),
    db.review.count({ where: { hidden: false } }),
    db.review.aggregate({ where: { hidden: false }, _avg: { rating: true } }),
    db.payment.aggregate({ where: { status: "RELEASED" }, _sum: { amountCents: true }, _count: { _all: true } }),
  ]);
  return {
    funnel: [
      { step: "Signed up", n: signups, pct: 100 as number | null },
      { step: "Finished onboarding", n: onboarded, pct: pct(onboarded, signups) },
      { step: "Verified as a student", n: verified, pct: pct(verified, signups) },
      { step: "Booked a service", n: customers, pct: pct(customers, signups) },
    ],
    supply: { providers, listingsLive, listingsAll, providerPct: pct(providers, verified) },
    bookings: { total: bookings, accepted, completed, acceptPct: pct(accepted, bookings), completePct: pct(completed, bookings) },
    repeat: { customers, repeatCustomers, repeatPct: pct(repeatCustomers, customers) },
    reviews: { count: reviews, avg: ratingAvg._avg.rating == null ? null : Math.round(ratingAvg._avg.rating * 10) / 10, reviewPct: pct(reviews, completed) },
    money: { paidBookings: released._count._all, releasedCents: released._sum.amountCents ?? 0 },
  };
}
