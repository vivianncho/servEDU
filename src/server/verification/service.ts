import type { EmailVerification } from "@prisma/client";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import { isVerifiedStudent, type CurrentUser } from "@/server/auth/guards";
import { emailDomain, isValidEmail, matchesApprovedDomain, normalizeEmail } from "@/server/campus/domains";
import { showCodesOnScreen } from "@/server/email/mailer";
import { codeEmail, sendEmail } from "@/server/email/send";
import { limitFor, waitText } from "@/server/rate-limit";
import { checkCode, CODE_TTL_MS, cooldownRemaining, generateCode, hashCode, MAX_ATTEMPTS } from "./codes";

type Purpose = "SCHOOL" | "ACCOUNT";

/** Create a code record and email it. If sending fails, the record is removed so the user can retry. */
async function issueCode(user: CurrentUser, purpose: Purpose, email: string, campusId: string | null): Promise<Result<{ email: string; devCode?: string }>> {
  const last = await db.emailVerification.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });
  const wait = cooldownRemaining(last?.createdAt ?? null);
  if (wait > 0) return err(`Wait ${wait}s before requesting another code.`);

  const code = generateCode();
  const record = await db.emailVerification.create({
    data: { userId: user.id, purpose, email, campusId, codeHash: hashCode(email, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
  });
  try {
    await sendEmail({
      to: email,
      kind: purpose === "SCHOOL" ? "SCHOOL_CODE" : "ACCOUNT_CODE",
      userId: user.id,
      ...codeEmail(code, purpose === "SCHOOL" ? "Here's your code to verify your school email on ServEDU." : "Here's your code to confirm your email on ServEDU."),
    });
  } catch (e) {
    console.error("[verification] email failed:", e instanceof Error ? e.message : e);
    await db.emailVerification.delete({ where: { id: record.id } });
    return err("We couldn't send the email right now. Try again in a minute.");
  }
  return ok({ email, devCode: showCodesOnScreen() ? code : undefined });
}

/** Check the latest code for a purpose; counts wrong attempts. Returns the record on success. */
async function consumeCode(user: CurrentUser, purpose: Purpose, input: string): Promise<Result<{ record: EmailVerification }>> {
  const record = await db.emailVerification.findFirst({ where: { userId: user.id, purpose, consumedAt: null }, orderBy: { createdAt: "desc" } });
  if (!record) return err("Request a code first.");
  switch (checkCode(record, input)) {
    case "MALFORMED":
      return err("Enter the 6-digit code.");
    case "EXPIRED":
      return err("That code expired. Send a new one.");
    case "TOO_MANY_ATTEMPTS":
      return err("Too many tries. Send a new code.");
    case "USED":
      return err("That code was already used.");
    case "WRONG": {
      const updated = await db.emailVerification.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
      const left = MAX_ATTEMPTS - updated.attempts;
      return err(left > 0 ? `Wrong code. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many tries. Send a new code.");
    }
  }
  return ok({ record });
}

// ---------------------------------------------------------------------------
// School email (the main way to become a verified student)

/** Step 1: check the email belongs to the chosen school, then send a code. */
export async function startSchoolEmailVerification(user: CurrentUser, rawEmail: string): Promise<Result<{ email: string; devCode?: string }>> {
  if (!user.campusId) return err("Choose your school first.");
  const campus = await db.campus.findFirst({ where: { id: user.campusId, active: true }, include: { domains: true } });
  if (!campus) return err("Choose your school first.");

  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) return err("Enter a valid email address.");

  const approved = campus.domains.map((d) => d.domain);
  if (!matchesApprovedDomain(email, approved)) {
    const other = await db.campusDomain.findUnique({ where: { domain: emailDomain(email) ?? "" }, include: { campus: true } });
    if (other && other.campusId !== campus.id) return err(`That's a ${other.campus.name} email. Switch your school to ${other.campus.shortName} to use it.`);
    return err(`Use your ${campus.shortName} email (${approved.map((d) => "@" + d).join(" or ")}).`);
  }

  const taken = await db.user.findFirst({ where: { schoolEmail: email, NOT: { id: user.id } }, select: { id: true } });
  if (taken) return err("That school email is already verified on another account.");

  return issueCode(user, "SCHOOL", email, campus.id);
}

/** The pending (unconsumed, unexpired) code for a purpose, for showing the code step. */
export function pendingVerification(userId: string, purpose: Purpose = "SCHOOL") {
  return db.emailVerification.findFirst({
    where: { userId, purpose, consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: MAX_ATTEMPTS } },
    orderBy: { createdAt: "desc" },
    select: { email: true, campusId: true, createdAt: true },
  });
}

/** Step 2: confirm the 6-digit code and record verification. */
export async function confirmSchoolEmailCode(user: CurrentUser, input: string): Promise<Result> {
  const r = await consumeCode(user, "SCHOOL", input);
  if (!r.ok) return r;
  const { record } = r;
  if (record.campusId !== user.campusId || !record.campusId) return err("You changed schools. Request a new code for your new school.");

  const taken = await db.user.findFirst({ where: { schoolEmail: record.email, NOT: { id: user.id } }, select: { id: true } });
  if (taken) return err("That school email is already verified on another account.");

  await db.$transaction([
    db.emailVerification.update({ where: { id: record.id }, data: { consumedAt: new Date() } }),
    db.user.update({
      where: { id: user.id },
      data: {
        schoolEmail: record.email,
        studentVerifiedAt: new Date(),
        studentVerificationMethod: "SCHOOL_EMAIL",
        verifiedCampusId: record.campusId,
        campusId: record.campusId,
        ...(record.email === user.email && { emailVerifiedAt: user.emailVerifiedAt ?? new Date() }),
      },
    }),
    // A school-email verification supersedes any manual review that was waiting.
    db.manualVerificationRequest.updateMany({ where: { userId: user.id, status: "PENDING" }, data: { status: "WITHDRAWN" } }),
  ]);
  return ok();
}

// ---------------------------------------------------------------------------
// Sign-in email (required before a manual review request, so the queue only
// holds reachable accounts)

export async function startAccountEmailVerification(user: CurrentUser): Promise<Result<{ email: string; devCode?: string }>> {
  if (user.emailVerifiedAt) return err("Your email is already confirmed.");
  return issueCode(user, "ACCOUNT", user.email, null);
}

export async function confirmAccountEmailCode(user: CurrentUser, input: string): Promise<Result> {
  const r = await consumeCode(user, "ACCOUNT", input);
  if (!r.ok) return r;
  if (r.record.email !== user.email) return err("Your sign-in email changed. Request a new code.");
  await db.$transaction([
    db.emailVerification.update({ where: { id: r.record.id }, data: { consumedAt: new Date() } }),
    db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } }),
  ]);
  return ok();
}

// ---------------------------------------------------------------------------
// Manual review (no approved school email). Campus + short note only; no documents.

export const MANUAL_NOTE_MIN = 20;

export async function requestManualReview(user: CurrentUser, rawNote: string): Promise<Result> {
  if (isVerifiedStudent(user)) return err("You're already verified.");
  if (!user.campusId) return err("Choose your school first.");
  if (!user.emailVerifiedAt) return err("Confirm your sign-in email first.");
  const note = rawNote.trim();
  if (note.length < MANUAL_NOTE_MIN) return err(`Tell us a bit more (at least ${MANUAL_NOTE_MIN} characters).`);
  if (note.length > 500) return err("Keep it under 500 characters.");
  if (await db.manualVerificationRequest.findFirst({ where: { userId: user.id, status: "PENDING" }, select: { id: true } })) {
    return err("Your request is already waiting for review.");
  }
  const lim = limitFor("manualReview", user.id);
  if (!lim.ok) return err(`Too many requests. Try again in ${waitText(lim.retryAfterSec)}.`);
  await db.manualVerificationRequest.create({ data: { userId: user.id, campusId: user.campusId, note } });
  return ok();
}

/** Latest manual review for the user's current school (pending or decided). */
export function latestManualReview(userId: string, campusId: string) {
  return db.manualVerificationRequest.findFirst({
    where: { userId, campusId, status: { in: ["PENDING", "REJECTED"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, note: true, decisionNote: true, createdAt: true, decidedAt: true },
  });
}
