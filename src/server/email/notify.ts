import { db } from "@/lib/db";
import { appUrl } from "./mailer";
import { sendEmail } from "./send";

/**
 * Best-effort notification email. A delivery failure is logged and never fails
 * the action that triggered it (the in-app state is the source of truth).
 */
export async function notifyUser(userId: string, subject: string, lines: string[], path?: string) {
  try {
    const user = await db.user.findUnique({ where: { id: userId }, select: { email: true, firstName: true, status: true } });
    if (!user || user.status !== "ACTIVE") return;
    const text = [`Hi ${user.firstName},`, "", ...lines, ...(path ? ["", appUrl(path)] : []), "", "— ServEDU"].join("\n");
    await sendEmail({ to: user.email, subject, text, kind: "NOTICE", userId });
  } catch (e) {
    console.error("[notify] failed:", e instanceof Error ? e.message : e);
  }
}
