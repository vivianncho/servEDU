// Passwordless sign-in: email → 6-digit code → signed in. One flow for new and
// returning students. A code sent to an approved school domain also verifies
// the student at that school.
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import { emailDomain, isValidEmail, normalizeEmail } from "@/server/campus/domains";
import { showCodesOnScreen } from "@/server/email/mailer";
import { codeEmail, purgeStaleData, sendEmail } from "@/server/email/send";
import { limitFor, waitText } from "@/server/rate-limit";
import { checkCode, CODE_TTL_MS, cooldownRemaining, generateCode, hashCode, MAX_ATTEMPTS } from "@/server/verification/codes";
import { createSession } from "./session";

export const LOGIN_COOKIE = "servedu_login";

/** The campus an email belongs to (exact domain match), if any. */
export async function campusForEmail(email: string) {
  const domain = emailDomain(email);
  if (!domain) return null;
  const d = await db.campusDomain.findUnique({ where: { domain }, include: { campus: true } });
  return d?.campus.active ? d.campus : null;
}

const findAccount = (email: string) => db.user.findFirst({ where: { OR: [{ email }, { schoolEmail: email }] } });

export async function startEmailLogin(rawEmail: string, ip: string): Promise<Result<{ email: string; devCode?: string; campusName: string | null }>> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) return err("Enter a valid email address.");
  for (const lim of [limitFor("loginEmail", email), limitFor("loginIp", ip)]) {
    if (!lim.ok) return err(`Too many codes requested. Try again in ${waitText(lim.retryAfterSec)}.`);
  }
  const user = await findAccount(email);
  if (user && user.status !== "ACTIVE") return err("This account is suspended. Contact support if you think that's a mistake.");

  const last = await db.emailVerification.findFirst({ where: { email, purpose: "LOGIN" }, orderBy: { createdAt: "desc" } });
  const wait = cooldownRemaining(last?.createdAt ?? null);
  if (wait > 0) return err(`We just sent a code. Wait ${wait}s to get a new one.`);

  void purgeStaleData();
  const campus = await campusForEmail(email);
  const code = generateCode();
  const record = await db.emailVerification.create({
    data: { purpose: "LOGIN", userId: user?.id ?? null, email, campusId: campus?.id ?? null, codeHash: hashCode(email, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
  });
  try {
    await sendEmail({
      to: email,
      kind: "LOGIN_CODE",
      userId: user?.id,
      ...codeEmail(code, campus ? `Here's your code to sign in to ServEDU. Using your ${campus.name} email also verifies you as a student there.` : "Here's your code to sign in to ServEDU."),
    });
  } catch (e) {
    console.error("[login] email failed:", e instanceof Error ? e.message : e);
    await db.emailVerification.delete({ where: { id: record.id } });
    return err("We couldn't send the email right now. Try again in a minute.");
  }
  (await cookies()).set(LOGIN_COOKIE, record.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: CODE_TTL_MS / 1000 });
  return ok({ email, devCode: showCodesOnScreen() ? code : undefined, campusName: campus?.name ?? null });
}

/** The code this browser is waiting on (for the "check your inbox" step). */
export async function pendingLogin() {
  const id = (await cookies()).get(LOGIN_COOKIE)?.value;
  if (!id) return null;
  return db.emailVerification.findFirst({
    where: { id, purpose: "LOGIN", consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: MAX_ATTEMPTS } },
    select: { email: true, campusId: true },
  });
}

/** Confirm the code, then sign in (creating the account on first sign-in). */
export async function confirmEmailLogin(input: string): Promise<Result<{ userId: string; needsOnboarding: boolean }>> {
  const jar = await cookies();
  const id = jar.get(LOGIN_COOKIE)?.value;
  const record = id ? await db.emailVerification.findFirst({ where: { id, purpose: "LOGIN", consumedAt: null } }) : null;
  if (!record) return err("That code expired. Send a new one.");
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
      const u = await db.emailVerification.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
      const left = MAX_ATTEMPTS - u.attempts;
      return err(left > 0 ? `That code doesn't match. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many tries. Send a new code.");
    }
  }

  const userId = await db.$transaction(async (tx) => {
    const consumed = await tx.emailVerification.updateMany({ where: { id: record.id, consumedAt: null }, data: { consumedAt: new Date() } });
    if (!consumed.count) return null;
    let user = await tx.user.findFirst({ where: { OR: [{ email: record.email }, { schoolEmail: record.email }] } });
    if (user && user.status !== "ACTIVE") return null;
    if (!user) {
      user = await tx.user.create({
        data: { email: record.email, firstName: "", emailVerifiedAt: new Date(), campusId: record.campusId, avatarHue: Math.floor(Math.random() * 360) },
      });
    } else if (record.email === user.email && !user.emailVerifiedAt) {
      await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    }
    // An approved school domain verifies the student at that school (unless
    // they're already verified elsewhere, or another account owns that email).
    if (record.campusId && !user.verifiedCampusId) {
      const owner = await tx.user.findFirst({ where: { schoolEmail: record.email, NOT: { id: user.id } }, select: { id: true } });
      if (!owner) {
        await tx.user.update({
          where: { id: user.id },
          data: { schoolEmail: record.email, studentVerifiedAt: new Date(), studentVerificationMethod: "SCHOOL_EMAIL", verifiedCampusId: record.campusId, campusId: record.campusId },
        });
        await tx.manualVerificationRequest.updateMany({ where: { userId: user.id, status: "PENDING" }, data: { status: "WITHDRAWN" } });
      }
    }
    return user.id;
  });
  if (!userId) return err("We couldn't sign you in. Send a new code.");

  jar.delete(LOGIN_COOKIE);
  await createSession(userId);
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { onboardedAt: true, campusId: true } });
  if (!u.campusId) {
    // Carry over the school a guest picked while browsing.
    const slug = jar.get("servedu_campus")?.value;
    const c = slug ? await db.campus.findFirst({ where: { slug, active: true } }) : null;
    if (c) await db.user.update({ where: { id: userId }, data: { campusId: c.id } });
  }
  return ok({ userId, needsOnboarding: !u.onboardedAt });
}
