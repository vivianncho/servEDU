import { db } from "@/lib/db";
import { money } from "@/lib/catalog";
import { err, ok, type Result } from "@/lib/result";
import { isVerifiedStudent, type CurrentUser } from "@/server/auth/guards";
import { notifyUser } from "@/server/email/notify";
import { nextStatus } from "@/server/bookings/state";
import { getPayments } from "./provider";

// ---------------------------------------------------------------- payouts (providers)

/** Start (or continue) payout setup. Returns where to send the provider next. */
export async function setupPayouts(user: CurrentUser): Promise<Result<{ url: string }>> {
  if (!isVerifiedStudent(user)) return err("Verify your school email first.");
  const p = getPayments();
  let accountId = user.payoutAccountId;
  if (!accountId) {
    accountId = await p.createPayoutAccount(user);
    await db.user.update({ where: { id: user.id }, data: { payoutAccountId: accountId } });
  }
  return ok({ url: await p.payoutOnboardingUrl(accountId) });
}

/** Re-read payout status from the provider (after onboarding, or on a webhook). */
export async function refreshPayouts(userId: string): Promise<boolean> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { payoutAccountId: true } });
  if (!u?.payoutAccountId) return false;
  const enabled = await getPayments().payoutsEnabled(u.payoutAccountId);
  await db.user.update({ where: { id: userId }, data: { payoutsEnabled: enabled } });
  return enabled;
}

export async function refreshPayoutsByAccount(accountId: string) {
  const u = await db.user.findFirst({ where: { payoutAccountId: accountId }, select: { id: true } });
  if (u) await refreshPayouts(u.id);
}

// ---------------------------------------------------------------- customer pays (funds held)

export async function startCheckout(user: CurrentUser, bookingId: string): Promise<Result<{ url: string }>> {
  const b = await db.booking.findFirst({ where: { id: bookingId, customerId: user.id }, include: { payment: true, listing: { select: { title: true } }, provider: { select: { firstName: true } } } });
  if (!b?.payment) return err("Nothing to pay for this booking.");
  if (b.status !== "ACCEPTED") return err("You can pay once the booking is confirmed.");
  if (b.payment.status !== "AWAITING_PAYMENT") return err("This booking is already paid.");
  const checkout = await getPayments(b.payment.provider).createCheckout({
    bookingId: b.id,
    amountCents: b.payment.amountCents,
    title: `${b.listing.title} with ${b.provider.firstName}`,
    customerEmail: user.email,
  });
  await db.payment.update({ where: { id: b.payment.id }, data: { checkoutId: checkout.id } });
  return ok({ url: checkout.url });
}

/**
 * Record a completed checkout (from the return redirect or the webhook; safe to
 * call more than once). A payment that arrives for a booking that no longer
 * needs it (cancelled, or paid twice) is refunded straight away.
 */
export async function recordCheckout(checkoutId: string, providerName?: string): Promise<Result<{ bookingId: string }>> {
  const p = getPayments(providerName);
  const c = await p.getCheckout(checkoutId);
  if (!c?.bookingId) return err("Payment not found.");
  if (!c.paid || !c.paymentIntentId) return err("Payment not completed.");
  const pay = await db.payment.findUnique({ where: { bookingId: c.bookingId }, include: { booking: { include: { listing: { select: { title: true } }, customer: { select: { firstName: true } } } } } });
  if (!pay) return err("Payment not found.");
  if (pay.paymentIntentId === c.paymentIntentId) return ok({ bookingId: pay.bookingId }); // already recorded

  const wanted = pay.status === "AWAITING_PAYMENT" && pay.booking.status === "ACCEPTED" && c.amountCents === pay.amountCents;
  if (wanted) {
    const r = await db.payment.updateMany({
      where: { id: pay.id, status: "AWAITING_PAYMENT" },
      data: { status: "HELD", paymentIntentId: c.paymentIntentId, checkoutId, heldAt: new Date() },
    });
    if (r.count) {
      await notifyUser(pay.booking.providerId, `Paid: ${pay.booking.listing.title}`, [
        `${pay.booking.customer.firstName} paid ${money(pay.amountCents)}. ServEDU holds it and sends it to you after they confirm you met.`,
      ], `/bookings/${pay.bookingId}`);
      return ok({ bookingId: pay.bookingId });
    }
  }
  // Duplicate or late payment: give it back.
  await p.refund({ bookingId: pay.bookingId, paymentIntentId: c.paymentIntentId, key: `refund-extra-${c.paymentIntentId}` });
  console.warn(`[payments] refunded unexpected payment ${c.paymentIntentId} for booking ${pay.bookingId}`);
  return ok({ bookingId: pay.bookingId });
}

// ---------------------------------------------------------------- release ("I met them")

async function release(paymentId: string): Promise<Result<{ transferId: string }>> {
  const pay = await db.payment.findUnique({ where: { id: paymentId }, include: { booking: { include: { provider: true } } } });
  if (!pay) return err("Payment not found.");
  const dest = pay.booking.provider.payoutAccountId;
  if (!dest) return err("The provider hasn't set up payouts.");
  const lock = await db.payment.updateMany({ where: { id: pay.id, status: { in: ["HELD", "DISPUTED"] } }, data: { status: "RELEASING" } });
  if (!lock.count) return err("This payment was already handled.");
  try {
    const t = await getPayments(pay.provider).transfer({ bookingId: pay.bookingId, amountCents: pay.amountCents - pay.feeCents, destination: dest, paymentIntentId: pay.paymentIntentId! });
    await db.payment.update({ where: { id: pay.id }, data: { status: "RELEASED", transferId: t.id, releasedAt: new Date() } });
    return ok({ transferId: t.id });
  } catch (e) {
    console.error("[payments] release failed:", e instanceof Error ? e.message : e);
    await db.payment.update({ where: { id: pay.id }, data: { status: pay.status } });
    return err("We couldn't release the payment right now. Try again in a minute.");
  }
}

/** The customer confirms they met the provider: payment goes to the provider and the booking completes. */
export async function confirmMet(user: CurrentUser, bookingId: string): Promise<Result> {
  const b = await db.booking.findFirst({ where: { id: bookingId, customerId: user.id }, include: { payment: true, listing: { select: { title: true } } } });
  if (!b) return err("Booking not found.");
  const t = nextStatus(b.status, "confirm_met", "customer", b.startsAt);
  if (!t.ok) return err(t.error);
  if (!b.payment || !["HELD", "DISPUTED"].includes(b.payment.status)) return err("Pay for the booking first.");

  const r = await release(b.payment.id);
  if (!r.ok) return r;
  await db.booking.update({ where: { id: b.id }, data: { status: "COMPLETED", metAt: new Date(), proposedStartsAt: null } });
  await notifyUser(b.providerId, `Payment released: ${b.listing.title}`, [
    `${user.firstName} confirmed you met. ${money(b.payment.amountCents - b.payment.feeCents)} is on its way to your payout account.`,
  ], `/bookings/${b.id}`);
  return ok();
}

// ---------------------------------------------------------------- refunds

/** Refund a held payment, or void one that was never paid. Used on cancel/decline and by admins. */
export async function refundOrVoid(bookingId: string): Promise<Result<{ refunded: boolean }>> {
  const pay = await db.payment.findUnique({ where: { bookingId }, include: { booking: { include: { listing: { select: { title: true } } } } } });
  if (!pay) return ok({ refunded: false });
  if (pay.status === "AWAITING_PAYMENT") {
    await db.payment.updateMany({ where: { id: pay.id, status: "AWAITING_PAYMENT" }, data: { status: "VOID" } });
    return ok({ refunded: false });
  }
  const lock = await db.payment.updateMany({ where: { id: pay.id, status: { in: ["HELD", "DISPUTED"] } }, data: { status: "REFUNDING" } });
  if (!lock.count) return ok({ refunded: false });
  try {
    const r = await getPayments(pay.provider).refund({ bookingId, paymentIntentId: pay.paymentIntentId! });
    await db.payment.update({ where: { id: pay.id }, data: { status: "REFUNDED", refundId: r.id, refundedAt: new Date() } });
    await notifyUser(pay.booking.customerId, `Refunded: ${pay.booking.listing.title}`, [`${money(pay.amountCents)} is being refunded to your card. It usually shows in 5–10 business days.`], `/bookings/${bookingId}`);
    return ok({ refunded: true });
  } catch (e) {
    console.error("[payments] refund failed:", e instanceof Error ? e.message : e);
    await db.payment.update({ where: { id: pay.id }, data: { status: pay.status } });
    return err("The refund didn't go through yet. Our team has been flagged and will finish it.");
  }
}

// ---------------------------------------------------------------- disputes

/** Either participant can ask ServEDU to step in (no-show, service not as described). Freezes the payment. */
export async function openDispute(user: CurrentUser, bookingId: string, rawNote: string): Promise<Result> {
  const note = rawNote.trim();
  if (note.length < 10) return err("Tell us what happened (a sentence or two).");
  const b = await db.booking.findFirst({ where: { id: bookingId, OR: [{ customerId: user.id }, { providerId: user.id }] }, include: { payment: true, listing: { select: { title: true } } } });
  if (!b?.payment) return err("Booking not found.");
  const r = await db.payment.updateMany({
    where: { id: b.payment.id, status: "HELD" },
    data: { status: "DISPUTED", disputeNote: note.slice(0, 1000), disputedById: user.id },
  });
  if (!r.count) return err(b.payment.status === "DISPUTED" ? "ServEDU is already reviewing this." : "There's no held payment to review.");
  const other = user.id === b.customerId ? b.providerId : b.customerId;
  await notifyUser(other, `ServEDU is reviewing: ${b.listing.title}`, [`${user.firstName} asked ServEDU to review this booking. The payment stays on hold until it's sorted out. Reply in the booking chat if you can help.`], `/bookings/${b.id}`);
  return ok();
}

// ---------------------------------------------------------------- admin

export async function adminResolvePayment(admin: CurrentUser, paymentId: string, decision: "RELEASE" | "REFUND", rawNote: string): Promise<Result> {
  const note = rawNote.trim();
  if (note.length < 5) return err("Add a short note for the audit log.");
  const pay = await db.payment.findUnique({ where: { id: paymentId } });
  if (!pay) return err("Payment not found.");
  if (decision === "RELEASE") {
    const r = await release(pay.id);
    if (!r.ok) return r;
    await db.booking.update({ where: { id: pay.bookingId }, data: { status: "COMPLETED" } });
  } else {
    const r = await refundOrVoid(pay.bookingId);
    if (!r.ok) return r;
    if (!r.refunded) return err("This payment can't be refunded.");
    await db.booking.updateMany({ where: { id: pay.bookingId, status: { in: ["REQUESTED", "RESCHEDULE_PROPOSED", "ACCEPTED"] } }, data: { status: "CANCELLED" } });
  }
  await db.moderationAction.create({ data: { adminId: admin.id, action: decision === "RELEASE" ? "RELEASE_PAYMENT" : "REFUND_PAYMENT", targetType: "BOOKING", targetId: pay.bookingId, note } });
  return ok();
}

/** Payments that need a person: disputes, stuck locks, refunds that failed, and money held long after the booking. */
export function paymentsNeedingAttention() {
  const stale = new Date(Date.now() - 3 * 86_400_000);
  return db.payment.findMany({
    where: {
      OR: [
        { status: { in: ["DISPUTED", "RELEASING", "REFUNDING"] } },
        { status: "HELD", booking: { status: { in: ["CANCELLED", "DECLINED"] } } },
        { status: "HELD", booking: { endsAt: { lt: stale } } },
      ],
    },
    orderBy: { updatedAt: "asc" },
    include: {
      booking: {
        include: {
          listing: { select: { title: true } },
          customer: { select: { id: true, firstName: true, email: true } },
          provider: { select: { id: true, firstName: true, email: true, payoutsEnabled: true } },
        },
      },
    },
  });
}

export async function earningsFor(userId: string) {
  const rows = await db.payment.groupBy({ by: ["status"], where: { booking: { providerId: userId } }, _sum: { amountCents: true, feeCents: true } });
  const sum = (s: string[]) => rows.filter((r) => s.includes(r.status)).reduce((a, r) => a + (r._sum.amountCents ?? 0) - (r._sum.feeCents ?? 0), 0);
  return { held: sum(["HELD", "DISPUTED", "RELEASING"]), released: sum(["RELEASED"]) };
}
