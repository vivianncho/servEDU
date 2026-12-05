import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const CODE_TTL_MS = 15 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_MS = 60 * 1000;

export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/**
 * Server secret for keyed hashes. A plain SHA-256 of a 6-digit code can be brute-forced
 * in milliseconds from a copy of the database; an HMAC can't without this secret.
 */
export function authSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET must be set (at least 32 characters). Generate one with: openssl rand -base64 48");
  return "servedu-development-secret-not-for-production";
}

/** Codes are bound to the email they were sent to, then hashed with the server secret. */
export function hashCode(email: string, code: string): string {
  return createHmac("sha256", authSecret()).update(`${email}:${code}`).digest("hex");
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
