import { z } from "zod";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import type { CurrentUser } from "@/server/auth/guards";
import { limitFor, waitText } from "@/server/rate-limit";

export const REPORT_TARGETS = ["USER", "LISTING", "MESSAGE", "REVIEW"] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];

export const REPORT_REASONS = {
  SAFETY: "Safety concern",
  HARASSMENT: "Harassment or hate",
  SCAM: "Scam, spam or off-platform payment pressure",
  INAPPROPRIATE: "Inappropriate photos or content",
  NOT_STUDENT: "Not a student / fake profile",
  OTHER: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

const reportInput = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.string().min(1).max(64),
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]], { message: "Pick a reason." }),
  details: z.string().trim().max(1000).default(""),
});

/** The reporter must be able to see what they report (no probing by id). */
async function canSee(user: CurrentUser, type: ReportTarget, id: string): Promise<boolean> {
  switch (type) {
    case "USER":
      return id !== user.id && !!(await db.user.findUnique({ where: { id }, select: { id: true } }));
    case "LISTING":
      return !!(await db.listing.findFirst({ where: { id, providerId: { not: user.id } }, select: { id: true } }));
    case "MESSAGE":
      return !!(await db.message.findFirst({
        where: { id, senderId: { not: user.id }, booking: { OR: [{ customerId: user.id }, { providerId: user.id }] } },
        select: { id: true },
      }));
    case "REVIEW":
      return !!(await db.review.findFirst({ where: { id, hidden: false, authorId: { not: user.id } }, select: { id: true } }));
  }
}

export async function createReport(user: CurrentUser, input: unknown): Promise<Result> {
  const parsed = reportInput.safeParse(input);
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Check the form.");
  const v = parsed.data;
  if (v.reason === "OTHER" && v.details.length < 5) return err("Tell us what happened.");
  if (!(await canSee(user, v.targetType, v.targetId))) return err("We couldn't find that.");
  const dup = await db.report.findFirst({ where: { reporterId: user.id, targetType: v.targetType, targetId: v.targetId, status: "OPEN" }, select: { id: true } });
  if (dup) return err("You already reported this. Our team will review it.");
  const lim = limitFor("report", user.id);
  if (!lim.ok) return err(`Too many reports. Try again in ${waitText(lim.retryAfterSec)}.`);
  await db.report.create({ data: { reporterId: user.id, ...v } });
  return ok();
}
