"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/auth/guards";
import {
  addCampus,
  addDomain,
  decideManualReview,
  moderateListing,
  removeDomain,
  resolveReport,
  setCampusActive,
  setCampusColors,
  setReviewHidden,
  setUserStatus,
} from "@/server/admin/service";
import type { Result } from "@/lib/result";
import { adminResolvePayment } from "@/server/payments/service";
import type { FormState } from "./account";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

async function done(r: Result, message: string): Promise<FormState> {
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { message };
}

export async function manualReviewDecisionAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const decision = str(fd, "decision") === "APPROVE" ? "APPROVE" : "REJECT";
  return done(await decideManualReview(admin, str(fd, "requestId"), decision, str(fd, "note")), decision === "APPROVE" ? "Approved." : "Rejected.");
}

/** One action for everything you can do from a report card. */
export async function reportDecisionAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const note = str(fd, "note");
  const op = str(fd, "op");
  const reportId = str(fd, "reportId");
  if (op === "hide_listing") {
    const r = await moderateListing(admin, str(fd, "listingId"), "REJECTED", note || "Hidden after a report.");
    if (!r.ok) return { error: r.error };
  } else if (op === "hide_review") {
    const r = await setReviewHidden(admin, str(fd, "reviewId"), true, note);
    if (!r.ok) return { error: r.error };
  } else if (op === "suspend") {
    const r = await setUserStatus(admin, str(fd, "userId"), "SUSPENDED", note || "Suspended after a report.");
    if (!r.ok) return { error: r.error };
  }
  const outcome = op === "dismiss" ? "DISMISSED" : "RESOLVED";
  return done(await resolveReport(admin, reportId, outcome, note), outcome === "DISMISSED" ? "Dismissed." : "Resolved.");
}

export async function listingModerationAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const decision = str(fd, "decision") === "APPROVED" ? "APPROVED" : "REJECTED";
  return done(await moderateListing(admin, str(fd, "listingId"), decision, str(fd, "note")), decision === "APPROVED" ? "Approved." : "Hidden.");
}

export async function reviewVisibilityAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const hidden = str(fd, "hidden") === "1";
  return done(await setReviewHidden(admin, str(fd, "reviewId"), hidden, str(fd, "note")), hidden ? "Review hidden." : "Review restored.");
}

export async function userStatusAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const status = str(fd, "status") === "SUSPENDED" ? "SUSPENDED" : "ACTIVE";
  return done(await setUserStatus(admin, str(fd, "userId"), status, str(fd, "note")), status === "SUSPENDED" ? "Suspended." : "Reinstated.");
}

export async function addCampusAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  return done(await addCampus(admin, { name: str(fd, "name"), shortName: str(fd, "shortName"), timezone: str(fd, "timezone"), domain: str(fd, "domain"), colorPrimary: str(fd, "colorPrimary") || undefined, colorAccent: str(fd, "colorAccent") || undefined }), "School added.");
}

export async function addDomainAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  return done(await addDomain(admin, str(fd, "campusId"), str(fd, "domain")), "Domain added.");
}

export async function removeDomainAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  return done(await removeDomain(admin, str(fd, "domainId")), "Domain removed.");
}

export async function campusActiveAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const active = str(fd, "active") === "1";
  return done(await setCampusActive(admin, str(fd, "campusId"), active), active ? "School shown." : "School hidden.");
}

export async function paymentDecisionAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const decision = str(fd, "decision") === "RELEASE" ? "RELEASE" : "REFUND";
  return done(await adminResolvePayment(admin, str(fd, "paymentId"), decision, str(fd, "note")), decision === "RELEASE" ? "Released to the provider." : "Refunded to the customer.");
}

export async function campusColorsAction(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const r = await setCampusColors(admin, str(fd, "campusId"), str(fd, "colorPrimary"), str(fd, "colorAccent"));
  if (r.ok) revalidatePath("/", "layout");
  return r.ok ? { message: "Colors saved." } : { error: r.error };
}
