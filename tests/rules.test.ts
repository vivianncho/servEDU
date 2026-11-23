import { describe, expect, it } from "vitest";
import { priceLabel } from "../src/lib/catalog";
import { emailDomain, maskEmail, matchesApprovedDomain, normalizeEmail, schoolDomainError } from "../src/server/campus/domains";
import { sizeError, sniff } from "../src/server/media/sniff";
import { rateLimit } from "../src/server/rate-limit";
import { createHmac } from "node:crypto";
import { agreedAmount, feeFor, verifyStripeSignature } from "../src/server/payments/money";
import { checkCode, cooldownRemaining, hashCode, MAX_ATTEMPTS } from "../src/server/verification/codes";
import { allowedActions, nextStatus } from "../src/server/bookings/state";
import { availabilityLabel, openSlots, zonedParts, zonedToUtc } from "../src/server/bookings/slots";

describe("school email domains", () => {
  const approved = ["demo.edu"];
  it("matches the exact domain, case-insensitively", () => {
    expect(matchesApprovedDomain("Riley@DEMO.edu ", approved)).toBe(true);
  });
  it("never trusts subdomains, lookalikes or a bare .edu", () => {
    expect(matchesApprovedDomain("a@cs.demo.edu", approved)).toBe(false);
    expect(matchesApprovedDomain("a@notdemo.edu", approved)).toBe(false);
    expect(matchesApprovedDomain("a@demo.edu.evil.com", approved)).toBe(false);
    expect(matchesApprovedDomain("a@other.edu", approved)).toBe(false);
    expect(matchesApprovedDomain("demo.edu", approved)).toBe(false);
  });
  it("parses and masks", () => {
    expect(emailDomain(normalizeEmail(" X@Y.EDU"))).toBe("y.edu");
    expect(emailDomain("@y.edu")).toBeNull();
    expect(maskEmail("amara@demo.edu")).toBe("a•••a@demo.edu");
  });
});

describe("verification codes", () => {
  const now = new Date("2026-01-01T12:00:00Z");
  const rec = (o = {}) => ({ email: "a@demo.edu", codeHash: hashCode("a@demo.edu", "123456"), attempts: 0, expiresAt: new Date(now.getTime() + 60_000), consumedAt: null, ...o });
  it("accepts the right code", () => expect(checkCode(rec(), "123 456", now)).toBe("OK"));
  it("rejects wrong, expired, used, over-attempted and malformed codes", () => {
    expect(checkCode(rec(), "654321", now)).toBe("WRONG");
    expect(checkCode(rec({ expiresAt: now }), "123456", now)).toBe("EXPIRED");
    expect(checkCode(rec({ consumedAt: now }), "123456", now)).toBe("USED");
    expect(checkCode(rec({ attempts: MAX_ATTEMPTS }), "123456", now)).toBe("TOO_MANY_ATTEMPTS");
    expect(checkCode(rec(), "12345", now)).toBe("MALFORMED");
  });
  it("binds the code to the email it was sent to", () => {
    expect(checkCode(rec({ email: "b@demo.edu" }), "123456", now)).toBe("WRONG");
  });
  it("enforces a resend cooldown", () => {
    expect(cooldownRemaining(new Date(now.getTime() - 10_000), now)).toBe(50);
    expect(cooldownRemaining(new Date(now.getTime() - 61_000), now)).toBe(0);
  });
});

describe("booking state machine", () => {
  const future = new Date(Date.now() + 3_600_000);
  const past = new Date(Date.now() - 3_600_000);
  it("only the provider answers requests", () => {
    expect(nextStatus("REQUESTED", "accept", "customer", future).ok).toBe(false);
    expect(nextStatus("REQUESTED", "accept", "provider", future)).toEqual({ ok: true, status: "ACCEPTED" });
    expect(nextStatus("REQUESTED", "decline", "provider", future)).toEqual({ ok: true, status: "DECLINED" });
  });
  it("completion = the customer confirms they met, from 30 minutes before the start", () => {
    const later = new Date(Date.now() + 3 * 3_600_000);
    const soon = new Date(Date.now() + 20 * 60_000);
    expect(nextStatus("ACCEPTED", "confirm_met", "provider", past).ok).toBe(false);
    expect(nextStatus("ACCEPTED", "confirm_met", "customer", later).ok).toBe(false);
    expect(nextStatus("ACCEPTED", "confirm_met", "customer", soon)).toEqual({ ok: true, status: "COMPLETED" });
    expect(nextStatus("ACCEPTED", "confirm_met", "customer", past)).toEqual({ ok: true, status: "COMPLETED" });
    expect(nextStatus("REQUESTED", "confirm_met", "customer", past).ok).toBe(false);
  });
  it("cancellation rules", () => {
    expect(nextStatus("REQUESTED", "cancel", "customer", future).ok).toBe(true);
    expect(nextStatus("ACCEPTED", "cancel", "provider", future).ok).toBe(true);
    expect(nextStatus("ACCEPTED", "cancel", "customer", past).ok).toBe(false);
    expect(nextStatus("COMPLETED", "cancel", "customer", future).ok).toBe(false);
  });
  it("exposes the same rules as buttons", () => {
    expect(allowedActions("REQUESTED", "provider", future)).toEqual(["accept", "propose", "decline"]);
    expect(allowedActions("REQUESTED", "customer", future)).toEqual(["cancel"]);
    expect(allowedActions("RESCHEDULE_PROPOSED", "customer", future)).toEqual(["accept_time", "cancel"]);
    expect(allowedActions("RESCHEDULE_PROPOSED", "provider", future)).toEqual(["propose", "decline"]);
  });
  it("reschedule: provider proposes, customer accepts", () => {
    expect(nextStatus("REQUESTED", "propose", "customer", future).ok).toBe(false);
    expect(nextStatus("REQUESTED", "propose", "provider", future)).toEqual({ ok: true, status: "RESCHEDULE_PROPOSED" });
    expect(nextStatus("ACCEPTED", "propose", "provider", future)).toEqual({ ok: true, status: "RESCHEDULE_PROPOSED" });
    expect(nextStatus("ACCEPTED", "propose", "provider", past).ok).toBe(false);
    expect(nextStatus("RESCHEDULE_PROPOSED", "accept_time", "provider", future).ok).toBe(false);
    expect(nextStatus("RESCHEDULE_PROPOSED", "accept_time", "customer", future)).toEqual({ ok: true, status: "ACCEPTED" });
    expect(nextStatus("RESCHEDULE_PROPOSED", "cancel", "customer", future)).toEqual({ ok: true, status: "CANCELLED" });
    expect(nextStatus("RESCHEDULE_PROPOSED", "cancel", "provider", future).ok).toBe(false);
    expect(nextStatus("COMPLETED", "propose", "provider", future).ok).toBe(false);
  });
});

describe("upload file types (magic bytes, never the file name)", () => {
  const bytes = (...parts: (number[] | string)[]) =>
    new Uint8Array([...parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)), ...new Array(16).fill(0)]);
  it("accepts common photo and video formats", () => {
    expect(sniff(bytes([0xff, 0xd8, 0xff, 0xe0]))).toMatchObject({ kind: "IMAGE", ext: "jpg" });
    expect(sniff(bytes([0x89], "PNG"))).toMatchObject({ kind: "IMAGE", ext: "png" });
    expect(sniff(bytes("RIFF", [0, 0, 0, 0], "WEBP"))).toMatchObject({ kind: "IMAGE", ext: "webp" });
    expect(sniff(bytes("GIF89a"))).toMatchObject({ kind: "IMAGE", ext: "gif" });
    expect(sniff(bytes([0, 0, 0, 0x20], "ftypisom"))).toMatchObject({ kind: "VIDEO", ext: "mp4" });
    expect(sniff(bytes([0, 0, 0, 0x14], "ftypqt  "))).toMatchObject({ kind: "VIDEO", ext: "mp4" }); // iPhone .mov
    expect(sniff(bytes([0x1a, 0x45, 0xdf, 0xa3]))).toMatchObject({ kind: "VIDEO", ext: "webm" });
  });
  it("rejects HEIC, SVG/HTML and junk", () => {
    expect(sniff(bytes([0, 0, 0, 0x18], "ftypheic"))).toHaveProperty("error");
    expect(sniff(bytes("<svg xmlns='http://www.w3.org/2000/svg'>"))).toHaveProperty("error");
    expect(sniff(bytes("<html><script>"))).toHaveProperty("error");
    expect(sniff(new Uint8Array(4))).toHaveProperty("error");
  });
  it("size limits by kind", () => {
    expect(sizeError("IMAGE", 9 * 1024 * 1024)).toBeNull();
    expect(sizeError("IMAGE", 11 * 1024 * 1024)).toMatch(/10 MB/);
    expect(sizeError("VIDEO", 70 * 1024 * 1024)).toBeNull();
    expect(sizeError("VIDEO", 80 * 1024 * 1024)).toMatch(/75 MB/);
  });
});

describe("rate limiter", () => {
  it("allows up to the limit per window, then reports when to retry", () => {
    const t = 1_000_000;
    expect(rateLimit("t:x", 2, 60_000, t).ok).toBe(true);
    expect(rateLimit("t:x", 2, 60_000, t + 1).ok).toBe(true);
    const third = rateLimit("t:x", 2, 60_000, t + 2);
    expect(third).toEqual({ ok: false, retryAfterSec: 60 });
    expect(rateLimit("t:y", 2, 60_000, t + 2).ok).toBe(true); // separate key
    expect(rateLimit("t:x", 2, 60_000, t + 60_001).ok).toBe(true); // new window
  });
});

describe("approving school domains (admin)", () => {
  it("accepts real school domains, rejects free mail and bare suffixes", () => {
    expect(schoolDomainError("demo.edu")).toBeNull();
    expect(schoolDomainError("@Students.Demo.edu")).toBeNull();
    expect(schoolDomainError("ox.ac.uk")).toBeNull();
    expect(schoolDomainError("gmail.com")).toMatch(/Free email/);
    expect(schoolDomainError("edu")).toBeTruthy();
    expect(schoolDomainError("edu.au")).toMatch(/suffix/);
    expect(schoolDomainError("ac.uk")).toMatch(/suffix/);
    expect(schoolDomainError("not a domain")).toBeTruthy();
  });
});

describe("time slots", () => {
  const tz = "America/New_York";
  it("converts campus wall-clock time to UTC across DST", () => {
    expect(zonedToUtc(2026, 0, 15, 10 * 60, tz).toISOString()).toBe("2026-01-15T15:00:00.000Z");
    expect(zonedToUtc(2026, 6, 15, 10 * 60, tz).toISOString()).toBe("2026-07-15T14:00:00.000Z");
  });
  it("generates slots inside windows, skipping busy and too-soon times", () => {
    const now = zonedToUtc(2026, 0, 12, 8 * 60, tz); // Monday 8:00 campus time
    expect(zonedParts(now, tz).weekday).toBe(1);
    const windows = [{ weekday: 1, startMinute: 9 * 60, endMinute: 13 * 60 }];
    const busy = [{ startsAt: zonedToUtc(2026, 0, 12, 11 * 60, tz), endsAt: zonedToUtc(2026, 0, 12, 12 * 60, tz) }];
    const slots = openSlots({ windows, durationMins: 60, busy, tz, now, limit: 3 });
    const hours = slots.map((s) => zonedParts(s, tz).h);
    expect(hours).toEqual([10, 12, 9]); // 9:00 too soon (2h lead), 11:00 busy, then next Monday 9:00
    expect(availabilityLabel(slots[0], tz, now)).toBe("Available today");
    expect(availabilityLabel(undefined, tz, now)).toBe("No openings this week");
  });
});

describe("pricing copy", () => {
  it("never shows a number for quotes", () => {
    expect(priceLabel("QUOTE", 5000)).toBe("Request a quote");
    expect(priceLabel("HOURLY", 2500)).toBe("$25/hr");
    expect(priceLabel("STARTING_AT", 1250)).toBe("From $12.50");
  });
});

describe("payment amounts", () => {
  it("FIXED is locked to the listed price", () => {
    expect(agreedAmount("FIXED", 2000, 45, "5")).toEqual({ ok: true, cents: 2000 });
  });
  it("STARTING_AT can go up, never below", () => {
    expect(agreedAmount("STARTING_AT", 9500, 300, "")).toEqual({ ok: true, cents: 9500 });
    expect(agreedAmount("STARTING_AT", 9500, 300, "120")).toEqual({ ok: true, cents: 12000 });
    expect(agreedAmount("STARTING_AT", 9500, 300, "80").ok).toBe(false);
  });
  it("HOURLY defaults to rate × length", () => {
    expect(agreedAmount("HOURLY", 3000, 120, "")).toEqual({ ok: true, cents: 6000 });
    expect(agreedAmount("HOURLY", 3000, 120, "$75.50")).toEqual({ ok: true, cents: 7550 });
  });
  it("QUOTE must be entered and in range", () => {
    expect(agreedAmount("QUOTE", null, 30, "").ok).toBe(false);
    expect(agreedAmount("QUOTE", null, 30, "0.5").ok).toBe(false);
    expect(agreedAmount("QUOTE", null, 30, "6000").ok).toBe(false);
    expect(agreedAmount("QUOTE", null, 30, "abc").ok).toBe(false);
    expect(agreedAmount("QUOTE", null, 30, "65")).toEqual({ ok: true, cents: 6500 });
  });
  it("platform fee", () => {
    expect(feeFor(10_000, 0)).toBe(0);
    expect(feeFor(10_000, 10)).toBe(1000);
    expect(feeFor(999, 10)).toBe(100);
    expect(feeFor(10_000, 90)).toBe(5000); // capped at 50%
  });
});

describe("Stripe webhook signatures", () => {
  const secret = "whsec_test";
  const body = '{"type":"checkout.session.completed"}';
  const sign = (t: number, b = body, s = secret) => `t=${t},v1=${createHmac("sha256", s).update(`${t}.${b}`).digest("hex")}`;
  const now = 1_800_000_000;
  it("accepts a valid, fresh signature", () => {
    expect(verifyStripeSignature(body, sign(now), secret, now)).toBe(true);
    expect(verifyStripeSignature(body, `${sign(now)},v1=deadbeef`, secret, now)).toBe(true);
  });
  it("rejects tampering, wrong secret, stale timestamps and missing headers", () => {
    expect(verifyStripeSignature(body + " ", sign(now), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, sign(now, body, "other"), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, sign(now - 600), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, null, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, sign(now), "", now)).toBe(false);
  });
});
