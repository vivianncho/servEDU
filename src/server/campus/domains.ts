// Pure school-email rules. No database access, so they are easy to test.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_RE.test(email);
}

/** Domain part of an already-normalized email, or null if malformed. */
export function emailDomain(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1 || at === email.length - 1) return null;
  return email.slice(at + 1);
}

/**
 * True only when the email's domain exactly equals one of the approved domains.
 * Subdomains are not implied ("cs.demo.edu" ≠ "demo.edu") and a bare ".edu"
 * suffix is never enough.
 */
export function matchesApprovedDomain(email: string, approved: readonly string[]): boolean {
  const domain = emailDomain(normalizeEmail(email));
  if (!domain) return false;
  return approved.some((d) => d.toLowerCase() === domain);
}

/** "amara.o@demo.edu" -> "a•••••o@demo.edu", for showing a verified email back. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  const local = email.slice(0, at);
  const shown = local.length <= 2 ? local[0] : local[0] + "•".repeat(Math.min(local.length - 2, 5)) + local.at(-1);
  return shown + email.slice(at);
}

// Domains an admin must never approve as a "school" domain.
const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com",
  "aol.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "yandex.com", "zoho.com",
]);
const BARE_SUFFIXES = new Set(["edu", "ac", "co", "com", "org", "net", "school", "k12"]);

/** Validate a domain an admin wants to approve. Returns an error message or null. */
export function schoolDomainError(raw: string): string | null {
  const d = raw.trim().toLowerCase().replace(/^@/, "");
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(d)) return "Enter a domain like school.edu.";
  if (FREE_MAIL.has(d)) return "Free email providers can't be school domains.";
  const labels = d.split(".");
  if (labels.length === 2 && BARE_SUFFIXES.has(labels[0])) return "That's a suffix, not a school's domain.";
  if (labels.length === 3 && BARE_SUFFIXES.has(labels[1]) && labels[0].length <= 3 && BARE_SUFFIXES.has(labels[0])) return "That's a suffix, not a school's domain.";
  return null;
}
export const normalizeDomain = (raw: string) => raw.trim().toLowerCase().replace(/^@/, "");
