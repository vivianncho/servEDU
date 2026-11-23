// Payments end to end with the fake provider: provider accepts (sets price) →
// customer pays (held) → customer taps "I met them" → released. Plus refunds,
// voids, late/duplicate payments, disputes and admin decisions.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/server/auth/guards";
import { transitionBooking } from "@/server/bookings/service";
import { completeFakeCheckout } from "@/server/payments/provider";
import { adminResolvePayment, confirmMet, openDispute, recordCheckout, refreshPayouts, setupPayouts, startCheckout } from "@/server/payments/service";

const load = (id: string) => db.user.findUniqueOrThrow({ where: { id }, include: { campus: true, verifiedCampus: true } }) as Promise<CurrentUser>;
const H = 3_600_000;

let C: string, pro: string, newbie: string, cust: string, admin: string, fixed: string, quote: string;
let n = 0;

/** A REQUESTED booking at a unique future time (skips slot logic, which has its own tests). */
async function requested(listingId: string, providerId: string, pricing: string, priceCents: number | null) {
  const startsAt = new Date(Date.now() + 72 * H + ++n * 2 * H);
  return (await db.booking.create({ data: { listingId, customerId: cust, providerId, startsAt, endsAt: new Date(startsAt.getTime() + H), location: "campus", pricing, priceCents } })).id;
}
/** Run the fake checkout for a booking and record it. */
async function pay(bookingId: string) {
  const s = await startCheckout(await load(cust), bookingId);
  expect(s.ok).toBe(true);
  const session = new URL(s.ok ? s.url : "", "http://x").searchParams.get("session")!;
  completeFakeCheckout(session);
  return { session, recorded: await recordCheckout(session, "fake") };
}
const payment = (bookingId: string) => db.payment.findUniqueOrThrow({ where: { bookingId } });

beforeAll(async () => {
  C = (await db.campus.create({ data: { slug: "omega", name: "Omega College", shortName: "Omega", domains: { create: [{ domain: "omega.edu" }] } } })).id;
  const student = (email: string, extra = {}) =>
    db.user.create({ data: { email, schoolEmail: email, firstName: email.split("@")[0], passwordHash: "x", campusId: C, verifiedCampusId: C, studentVerifiedAt: new Date(), ...extra } });
  pro = (await student("pro@omega.edu", { payoutAccountId: "fake_acct_pro", payoutsEnabled: true })).id;
  newbie = (await student("newbie@omega.edu")).id;
  cust = (await student("cust@omega.edu")).id;
  admin = (await db.user.create({ data: { email: "money-admin@servedu.test", firstName: "Admin", passwordHash: "x", isAdmin: true } })).id;
  const mk = (providerId: string, pricing: string, priceCents: number | null) =>
    db.listing.create({ data: { providerId, campusId: C, title: `Omega ${pricing}`, category: "tech", short: "A test service here.", pricing, priceCents, locations: "campus" } });
  fixed = (await mk(pro, "FIXED", 2500)).id;
  quote = (await mk(pro, "QUOTE", null)).id;
});

describe("accepting", () => {
  it("requires payout setup first", async () => {
    const l = await db.listing.create({ data: { providerId: newbie, campusId: C, title: "Newbie", category: "tech", short: "A test service here.", pricing: "FIXED", priceCents: 1000, locations: "campus" } });
    const id = await requested(l.id, newbie, "FIXED", 1000);
    const r = await transitionBooking(await load(newbie), id, "accept");
    expect(!r.ok && r.error).toMatch(/payouts/);

    expect((await setupPayouts(await load(newbie))).ok).toBe(true);
    expect(await refreshPayouts(newbie)).toBe(true);
    expect((await transitionBooking(await load(newbie), id, "accept")).ok).toBe(true);
  });

  it("creates a payment at the agreed price (quotes need a price)", async () => {
    const q = await requested(quote, pro, "QUOTE", null);
    expect((await transitionBooking(await load(pro), q, "accept")).ok).toBe(false);
    expect((await transitionBooking(await load(pro), q, "accept", { amount: "65" })).ok).toBe(true);
    const p = await payment(q);
    expect(p).toMatchObject({ amountCents: 6500, feeCents: 650, status: "AWAITING_PAYMENT", provider: "fake" });
  });
});

describe("pay → held → 'I met them' → released", () => {
  it("only releases when the customer confirms, near or after the start time", async () => {
    const id = await requested(fixed, pro, "FIXED", 2500);
    await transitionBooking(await load(pro), id, "accept");
    expect((await payment(id)).amountCents).toBe(2500);

    // Only the customer can check out.
    expect((await startCheckout(await load(pro), id)).ok).toBe(false);

    const { session, recorded } = await pay(id);
    expect(recorded.ok).toBe(true);
    expect((await payment(id)).status).toBe("HELD");
    expect((await recordCheckout(session, "fake")).ok).toBe(true); // idempotent
    expect((await payment(id)).status).toBe("HELD");

    // Too early (starts in 3+ days), and the provider can't release it themselves.
    expect((await confirmMet(await load(cust), id)).ok).toBe(false);
    expect((await transitionBooking(await load(pro), id, "confirm_met")).ok).toBe(false);
    expect((await payment(id)).status).toBe("HELD");

    // Meetup time arrives.
    await db.booking.update({ where: { id }, data: { startsAt: new Date(Date.now() - 10 * 60_000), endsAt: new Date(Date.now() + 50 * 60_000) } });
    expect((await transitionBooking(await load(cust), id, "confirm_met")).ok).toBe(true);
    const p = await payment(id);
    expect(p.status).toBe("RELEASED");
    expect(p.transferId).toMatch(/^fake_tr_/);
    const b = await db.booking.findUniqueOrThrow({ where: { id } });
    expect(b.status).toBe("COMPLETED");
    expect(b.metAt).not.toBeNull();

    expect((await confirmMet(await load(cust), id)).ok).toBe(false); // can't release twice
  });
});

describe("refunds", () => {
  it("cancelling a paid booking refunds it; cancelling before paying voids it", async () => {
    const paid = await requested(fixed, pro, "FIXED", 2500);
    await transitionBooking(await load(pro), paid, "accept");
    await pay(paid);
    expect((await transitionBooking(await load(cust), paid, "cancel")).ok).toBe(true);
    const p = await payment(paid);
    expect(p.status).toBe("REFUNDED");
    expect(p.refundId).toMatch(/^fake_re_/);

    const unpaid = await requested(fixed, pro, "FIXED", 2500);
    await transitionBooking(await load(pro), unpaid, "accept");
    expect((await transitionBooking(await load(pro), unpaid, "cancel")).ok).toBe(true);
    expect((await payment(unpaid)).status).toBe("VOID");
  });

  it("a payment that arrives after cancellation is refunded, not kept", async () => {
    const id = await requested(fixed, pro, "FIXED", 2500);
    await transitionBooking(await load(pro), id, "accept");
    const s = await startCheckout(await load(cust), id);
    const session = new URL(s.ok ? s.url : "", "http://x").searchParams.get("session")!;
    await transitionBooking(await load(cust), id, "cancel"); // VOID
    completeFakeCheckout(session); // customer finishes paying in another tab
    expect((await recordCheckout(session, "fake")).ok).toBe(true);
    const p = await payment(id);
    expect(p.status).toBe("VOID");
    expect(p.paymentIntentId).toBeNull();
  });
});

describe("disputes", () => {
  it("freeze the payment until an admin refunds or releases it", async () => {
    const id = await requested(fixed, pro, "FIXED", 2500);
    await transitionBooking(await load(pro), id, "accept");
    await pay(id);
    expect((await openDispute(await load(cust), id, "short")).ok).toBe(false);
    expect((await openDispute(await load(cust), id, "They never showed up at the library.")).ok).toBe(true);
    expect((await payment(id)).status).toBe("DISPUTED");

    const boss = await load(admin);
    const p = await payment(id);
    expect((await adminResolvePayment(boss, p.id, "REFUND", "")).ok).toBe(false); // note required
    expect((await adminResolvePayment(boss, p.id, "REFUND", "Provider no-show confirmed in chat")).ok).toBe(true);
    expect((await payment(id)).status).toBe("REFUNDED");
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe("CANCELLED");
    expect(await db.moderationAction.count({ where: { action: "REFUND_PAYMENT", targetId: id } })).toBe(1);
  });
});
