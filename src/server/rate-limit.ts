// Fixed-window rate limiter. In-memory, so it is per server instance: fine for a
// single-instance pilot. Move to Postgres/Redis before running several instances.

type Bucket = { count: number; resetAt: number };
const g = globalThis as unknown as { __servEduBuckets?: Map<string, Bucket> };
const buckets = (g.__servEduBuckets ??= new Map());

export type Limit = { ok: true } | { ok: false; retryAfterSec: number };

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): Limit {
  if (buckets.size > 50_000) for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  if (b.count >= limit) return { ok: false, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
  b.count++;
  return { ok: true };
}

export const waitText = (s: number) => (s < 90 ? `${s} seconds` : `${Math.ceil(s / 60)} minutes`);

/** Shared limits so every entry point uses the same numbers. */
export const LIMITS = {
  loginEmail: [5, 15 * 60_000],
  loginIp: [30, 15 * 60_000],
  message: [20, 60_000],
  report: [10, 60 * 60_000],
  upload: [40, 10 * 60_000],
  bookingRequest: [10, 60 * 60_000],
  manualReview: [3, 24 * 60 * 60_000],
} as const satisfies Record<string, readonly [number, number]>;

export function limitFor(name: keyof typeof LIMITS, id: string): Limit {
  const [n, ms] = LIMITS[name];
  return rateLimit(`${name}:${id}`, n, ms);
}

/** Test helper. */
export function resetRateLimits() {
  buckets.clear();
}
