import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export const CODE_TTL_MS = 15 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_MS = 60 * 1000;

export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** Codes are bound to the email they were sent to, then hashed. */
export function hashCode(email: string, code: string): string {
  return createHash("sha256").update(`${email}:${code}`).digest("hex");
}

export type CodeCheck = "OK" | "EXPIRED" | "TOO_MANY_ATTEMPTS" | "USED" | "WRONG" | "MALFORMED";

export function checkCode(
  record: { email: string; codeHash: string; attempts: number; expiresAt: Date; consumedAt: Date | null },
  input: string,
  now: Date = new Date(),
): CodeCheck {
  const code = input.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return "MALFORMED";
  if (record.consumedAt) return "USED";
  if (record.attempts >= MAX_ATTEMPTS) return "TOO_MANY_ATTEMPTS";
  if (now >= record.expiresAt) return "EXPIRED";
  const a = Buffer.from(hashCode(record.email, code), "hex");
  const b = Buffer.from(record.codeHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b) ? "OK" : "WRONG";
}

/** Seconds left before another code may be sent, or 0. */
export function cooldownRemaining(lastSentAt: Date | null, now: Date = new Date()): number {
  if (!lastSentAt) return 0;
  const left = lastSentAt.getTime() + RESEND_COOLDOWN_MS - now.getTime();
  return left > 0 ? Math.ceil(left / 1000) : 0;
}
