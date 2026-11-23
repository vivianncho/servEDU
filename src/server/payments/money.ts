// Pure payment rules (no I/O), tested in tests/rules.test.ts.
import { createHmac, timingSafeEqual } from "node:crypto";

export const MIN_CENTS = 100;
export const MAX_CENTS = 500_000;

export type Amount = { ok: true; cents: number } | { ok: false; error: string };

/**
 * The amount the provider sets when accepting.
 * FIXED: always the listed price. STARTING_AT: at least the listed price.
 * HOURLY: defaults to rate × session length. QUOTE: provider must enter it.
 */
export function agreedAmount(pricing: string, priceCents: number | null, durationMins: number, input: string | null | undefined): Amount {
  const listed = priceCents ?? 0;
  if (pricing === "FIXED") return listed >= MIN_CENTS ? { ok: true, cents: listed } : { ok: false, error: "This service has no price set." };
  const raw = (input ?? "").replace(/[$,\s]/g, "");
  let cents: number;
  if (!raw) {
    if (pricing === "HOURLY") cents = Math.round((listed * durationMins) / 60);
    else if (pricing === "STARTING_AT") cents = listed;
    else return { ok: false, error: "Enter the price you're quoting." };
  } else {
    const n = Number(raw);
    if (!Number.isFinite(n)) return { ok: false, error: "Enter a price like 45 or 45.50." };
    cents = Math.round(n * 100);
  }
  if (cents < MIN_CENTS || cents > MAX_CENTS) return { ok: false, error: "Price must be between $1 and $5,000." };
  if (pricing === "STARTING_AT" && cents < listed) return { ok: false, error: `Your listing starts at $${(listed / 100).toFixed(2)}. The price can't be lower.` };
  return { ok: true, cents };
}

/** Platform fee in cents (PLATFORM_FEE_PERCENT, default 0, capped at 50%). */
export function feeFor(amountCents: number, percent = Number(process.env.PLATFORM_FEE_PERCENT ?? 0)): number {
  const p = Number.isFinite(percent) ? Math.min(Math.max(percent, 0), 50) : 0;
  return Math.round((amountCents * p) / 100);
}

/** Verify a Stripe-Signature header (t=…,v1=…) over the raw body, with a 5-minute tolerance. */
export function verifyStripeSignature(rawBody: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!header || !secret) return false;
  const pairs = header.split(",").map((kv) => {
    const i = kv.indexOf("=");
    return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()] as const;
  });
  const t = Number(pairs.find(([k]) => k === "t")?.[1]);
  if (!Number.isFinite(t) || Math.abs(nowSec - t) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
  return pairs
    .filter(([k]) => k === "v1")
    .some(([, v]) => {
      const got = Buffer.from(v, "hex");
      return got.length === expected.length && timingSafeEqual(got, expected);
    });
}
