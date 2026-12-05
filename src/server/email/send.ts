// The one way ServEDU sends email. Every send is recorded in EmailLog (recipient,
// kind, subject, outcome) — never the body or a code.
import { db } from "@/lib/db";
import { getMailer } from "./mailer";

export type EmailKind = "LOGIN_CODE" | "SCHOOL_CODE" | "ACCOUNT_CODE" | "NOTICE";

const LOG_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;

export async function sendEmail(msg: { to: string; subject: string; text: string; html?: string; kind: EmailKind; userId?: string | null }): Promise<void> {
  let provider = process.env.EMAIL_PROVIDER ?? "console";
  try {
    const mailer = getMailer();
    provider = mailer.name;
    const providerId = await mailer.send(msg);
    await record(msg, provider, "SENT", providerId);
  } catch (e) {
    await record(msg, provider, "FAILED", null, e instanceof Error ? e.message : String(e));
    throw e;
  }
}

async function record(msg: { to: string; subject: string; kind: EmailKind; userId?: string | null }, provider: string, status: "SENT" | "FAILED", providerId: string | null, error?: string) {
  try {
    await db.emailLog.create({
      data: { to: msg.to, subject: msg.subject, kind: msg.kind, userId: msg.userId ?? null, provider, status, providerId, error: error?.slice(0, 500) ?? null },
    });
  } catch (e) {
    console.error("[email] couldn't write the email log:", e instanceof Error ? e.message : e);
  }
}

let lastPurge = 0;
/**
 * Delete data we no longer need: used/expired sign-in codes, expired sessions and
 * old email log rows. Runs at most once an hour, piggybacking on sign-in requests.
 */
export async function purgeStaleData(now = Date.now()) {
  if (now - lastPurge < 60 * 60 * 1000) return;
  lastPurge = now;
  try {
    const day = new Date(now - 24 * 60 * 60 * 1000);
    await db.$transaction([
      db.emailVerification.deleteMany({ where: { OR: [{ expiresAt: { lt: day } }, { consumedAt: { lt: day } }] } }),
      db.session.deleteMany({ where: { expiresAt: { lt: new Date(now) } } }),
      db.emailLog.deleteMany({ where: { createdAt: { lt: new Date(now - LOG_RETENTION_MS) } } }),
    ]);
  } catch (e) {
    console.error("[purge] failed:", e instanceof Error ? e.message : e);
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A 6-digit code email. The code goes in the body only, never the subject (lock-screen previews, logs). */
export function codeEmail(code: string, intro: string) {
  const subject = "Your ServEDU code";
  const text = `${intro}\n\n${code}\n\nIt expires in 15 minutes. Never share this code — ServEDU will never ask you for it.\nIf you didn't ask for this, you can ignore this email.`;
  const html = `<!doctype html><html><body style="margin:0;background:#f5f7fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#33415c">
<div style="max-width:440px;margin:0 auto;padding:32px 24px">
<div style="font-weight:800;font-size:22px;color:#13284d">ServEDU</div>
<p style="font-size:15px;line-height:1.5;margin:24px 0 12px">${esc(intro)}</p>
<div style="font-size:34px;font-weight:700;letter-spacing:8px;color:#13284d;background:#fff;border:1px solid #dde4ee;border-radius:14px;padding:16px;text-align:center">${esc(code)}</div>
<p style="font-size:13px;line-height:1.5;color:#6b778c;margin:16px 0 0">It expires in 15 minutes. Never share this code — ServEDU will never ask you for it. If you didn't ask for this, you can ignore this email.</p>
</div></body></html>`;
  return { subject, text, html };
}
