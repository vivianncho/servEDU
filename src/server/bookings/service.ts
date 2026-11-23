import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { fmtInZone, money, splitList } from "@/lib/catalog";
import { err, ok, type Result } from "@/lib/result";
import type { CurrentUser, VerifiedStudent } from "@/server/auth/guards";
import { notifyUser } from "@/server/email/notify";
import { slotsForListing, visibleAt } from "@/server/listings/queries";
import { limitFor, waitText } from "@/server/rate-limit";
import { isBlockedEitherWay } from "@/server/safety/blocks";
import { agreedAmount, feeFor } from "@/server/payments/money";
import { paymentsProviderName } from "@/server/payments/provider";
import { confirmMet, refundOrVoid } from "@/server/payments/service";
import { nextStatus, OPEN_STATUSES, type BookingAction } from "./state";

const requestInput = z.object({
  listingId: z.string().min(1),
  startsAt: z.string().datetime(),
  location: z.string().min(1, "Pick where."),
  note: z.string().trim().max(500).default(""),
});

const when = (d: Date, tz: string) => {
  const f = fmtInZone(d, tz);
  return `${f.day} at ${f.time}`;
};

/**
 * Request a service. Only verified students can request, and only from a
 * provider verified at the same school who hasn't blocked them (or been blocked).
 * The chosen time must be one of the provider's open slots (re-computed here,
 * never trusted from the client).
 */
export async function requestBooking(user: VerifiedStudent, input: unknown): Promise<Result<{ id: string }>> {
  const parsed = requestInput.safeParse(input);
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Check the form.");
  const v = parsed.data;

  const listing = await db.listing.findFirst({
    where: { AND: [{ id: v.listingId }, visibleAt(user.verifiedCampusId, user.id)] },
    include: { campus: true },
  });
  if (!listing) return err("This service isn't available at your school.");
  if (listing.providerId === user.id) return err("You can't request your own service.");
  if (!splitList(listing.locations, ",").includes(v.location)) return err("Pick one of the listed locations.");

  const startsAt = new Date(v.startsAt);
  const slots = await slotsForListing(listing, listing.campus.timezone, 50);
  if (!slots.some((s) => s.getTime() === startsAt.getTime())) return err("That time is no longer open. Pick another.");

  const dup = await db.booking.findFirst({ where: { listingId: listing.id, customerId: user.id, status: { in: ["REQUESTED", "RESCHEDULE_PROPOSED"] } } });
  if (dup) return err("You already have a pending request for this service.");

  const lim = limitFor("bookingRequest", user.id);
  if (!lim.ok) return err(`You've sent a lot of requests. Try again in ${waitText(lim.retryAfterSec)}.`);

  const booking = await db.booking.create({
    data: {
      listingId: listing.id,
      customerId: user.id,
      providerId: listing.providerId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + listing.durationMins * 60_000),
      location: v.location,
      note: v.note,
      pricing: listing.pricing,
      priceCents: listing.priceCents,
      messages: v.note ? { create: { senderId: user.id, body: v.note } } : undefined,
    },
  });
  await notifyUser(
    listing.providerId,
    `New request: ${listing.title}`,
    [`${user.firstName} requested ${listing.title} for ${when(startsAt, listing.campus.timezone)}.`, ...(v.note ? [`Note: "${v.note}"`] : []), "Accept, decline or propose a new time:"],
    `/bookings/${booking.id}`,
  );
  return ok({ id: booking.id });
}

const participantOnly = (user: CurrentUser) => ({ OR: [{ customerId: user.id }, { providerId: user.id }] });
const miniUser = { select: { id: true, firstName: true, lastInitial: true, avatarHue: true, avatarKey: true, studentVerificationMethod: true } } as const;
const cover = { orderBy: [{ position: "asc" as const }, { createdAt: "asc" as const }], take: 1 } satisfies Prisma.Listing$mediaArgs;

/** Returns the booking only to its two participants. */
export function bookingForParticipant(user: CurrentUser, id: string) {
  return db.booking.findFirst({
    where: { id, ...participantOnly(user) },
    include: {
      listing: { include: { campus: true, media: cover } },
      customer: miniUser,
      provider: miniUser,
      messages: { orderBy: { createdAt: "asc" }, select: { id: true, body: true, senderId: true, createdAt: true } },
      review: true,
      payment: true,
    },
  });
}

export function bookingsFor(user: CurrentUser) {
  return db.booking.findMany({
    where: participantOnly(user),
    orderBy: { startsAt: "asc" },
    include: {
      listing: { select: { title: true, category: true, hue: true, campus: { select: { timezone: true } }, media: cover } },
      customer: miniUser,
      provider: miniUser,
      review: { select: { id: true, rating: true } },
      payment: { select: { status: true, amountCents: true } },
    },
  });
}

type TransitionOpts = { startsAt?: string; amount?: string };

export async function transitionBooking(user: CurrentUser, id: string, action: BookingAction, opts: TransitionOpts = {}): Promise<Result> {
  // "I met them" moves money, so it lives with payments.
  if (action === "confirm_met") return confirmMet(user, id);
  const b = await db.booking.findFirst({ where: { id, ...participantOnly(user) }, include: { listing: { include: { campus: true } } } });
  if (!b) return err("Booking not found.");
  const role = b.providerId === user.id ? "provider" : "customer";
  const t = nextStatus(b.status, action, role, b.startsAt);
  if (!t.ok) return err(t.error);
  const tz = b.listing.campus.timezone;
  const durMs = b.endsAt.getTime() - b.startsAt.getTime();

  const clashes = (start: Date, end: Date) =>
    db.booking.findFirst({ where: { providerId: b.providerId, status: "ACCEPTED", id: { not: b.id }, startsAt: { lt: end }, endsAt: { gt: start } }, select: { id: true } });

  let data: { status: string; startsAt?: Date; endsAt?: Date; proposedStartsAt: Date | null };
  switch (action) {
    case "propose": {
      const parsed = z.string().datetime().safeParse(opts.startsAt);
      if (!parsed.success) return err("Pick a new time.");
      const at = new Date(parsed.data);
      if (at.getTime() === b.startsAt.getTime()) return err("That's the current time. Pick a different one.");
      const slots = await slotsForListing(b.listing, tz, 50);
      if (!slots.some((s) => s.getTime() === at.getTime())) return err("That time isn't open in your availability anymore.");
      data = { status: t.status, proposedStartsAt: at };
      break;
    }
    case "accept_time": {
      const at = b.proposedStartsAt;
      if (!at || at <= new Date()) return err("That proposed time has passed. Ask for a new one.");
      if (await clashes(at, new Date(at.getTime() + durMs))) return err("The provider is no longer free then. Message them to pick another time.");
      data = { status: t.status, startsAt: at, endsAt: new Date(at.getTime() + durMs), proposedStartsAt: null };
      break;
    }
    case "accept": {
      if (!user.payoutsEnabled) return err("Set up payouts in Profile before accepting, so you can get paid.");
      const amt = agreedAmount(b.pricing, b.priceCents, b.listing.durationMins, opts.amount);
      if (!amt.ok) return err(amt.error);
      if (await clashes(b.startsAt, b.endsAt)) return err("You already have a booking at that time.");
      const r = await db.$transaction(async (tx) => {
        const u = await tx.booking.updateMany({ where: { id: b.id, status: b.status, updatedAt: b.updatedAt }, data: { status: t.status, proposedStartsAt: null } });
        if (!u.count) return false;
        await tx.payment.create({ data: { bookingId: b.id, provider: paymentsProviderName(), amountCents: amt.cents, feeCents: feeFor(amt.cents) } });
        return true;
      });
      if (!r) return err("This booking just changed. Refresh and try again.");
      await notifyUser(b.customerId, `Confirmed: ${b.listing.title} — pay to lock it in`, [
        `${user.firstName} accepted your request for ${when(b.startsAt, tz)}. The price is ${money(amt.cents)}.`,
        `Pay now to lock it in. ServEDU holds your money and only sends it to ${user.firstName} after you tap "I met ${user.firstName}".`,
      ], `/bookings/${b.id}`);
      return ok();
    }
    default:
      data = { status: t.status, proposedStartsAt: null };
  }

  // Guard against a concurrent change: only update if nothing changed since we read it.
  const r = await db.booking.updateMany({ where: { id: b.id, status: b.status, updatedAt: b.updatedAt }, data });
  if (!r.count) return err("This booking just changed. Refresh and try again.");

  // Cancelled or declined: give the money back (or void an unpaid payment).
  let refundNote = "";
  if (data.status === "CANCELLED" || data.status === "DECLINED") {
    const rf = await refundOrVoid(b.id);
    refundNote = !rf.ok ? ` ${rf.error}` : rf.refunded ? " The payment is being refunded in full." : "";
  }

  const other = role === "provider" ? b.customerId : b.providerId;
  const title = b.listing.title;
  const name = user.firstName;
  const msg: Record<BookingAction, [string, string]> = {
    accept: [`Confirmed: ${title}`, `${name} accepted your request for ${when(b.startsAt, tz)}.`],
    decline: [`Request declined: ${title}`, `${name} can't take this booking.${refundNote} Other students at your school may be free.`],
    propose: [`New time proposed: ${title}`, `${name} proposed ${data.proposedStartsAt ? when(data.proposedStartsAt, tz) : "a new time"} instead. Accept it or cancel:`],
    accept_time: [`New time confirmed: ${title}`, `${name} accepted the new time, ${data.startsAt ? when(data.startsAt, tz) : ""}.`],
    cancel: [`Cancelled: ${title}`, `${name} cancelled the booking for ${when(b.startsAt, tz)}.${refundNote}`],
    confirm_met: ["", ""],
  };
  const [subject, line] = msg[action];
  await notifyUser(other, subject, [line], `/bookings/${b.id}`);
  return refundNote.startsWith(" The refund didn't") ? err(`Cancelled.${refundNote}`) : ok();
}

export async function sendMessage(user: CurrentUser, bookingId: string, body: string): Promise<Result> {
  const text = body.trim();
  if (!text) return err("Write a message first.");
  if (text.length > 1000) return err("Keep messages under 1,000 characters.");
  const b = await db.booking.findFirst({ where: { id: bookingId, ...participantOnly(user) }, select: { id: true, status: true, customerId: true, providerId: true } });
  if (!b) return err("Booking not found.");
  if (![...OPEN_STATUSES, "COMPLETED"].includes(b.status as (typeof OPEN_STATUSES)[number])) return err("This conversation is closed.");
  const other = b.customerId === user.id ? b.providerId : b.customerId;
  if (await isBlockedEitherWay(user.id, other)) return err("You can't message this person.");
  const lim = limitFor("message", user.id);
  if (!lim.ok) return err(`Slow down a little. Try again in ${waitText(lim.retryAfterSec)}.`);
  await db.message.create({ data: { bookingId, senderId: user.id, body: text } });
  return ok();
}

export async function leaveReview(user: CurrentUser, bookingId: string, rating: number, body: string): Promise<Result> {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return err("Pick 1 to 5 stars.");
  const b = await db.booking.findFirst({ where: { id: bookingId, customerId: user.id }, include: { review: true, listing: { select: { title: true } } } });
  if (!b) return err("Booking not found.");
  if (b.status !== "COMPLETED") return err("You can review after the booking is completed.");
  if (b.review) return err("You already reviewed this booking.");
  await db.review.create({ data: { bookingId, authorId: user.id, rating, body: body.trim().slice(0, 1000) } });
  await notifyUser(b.providerId, `New review on ${b.listing.title}`, [`${user.firstName} left you ${rating} star${rating === 1 ? "" : "s"}.`], `/bookings/${b.id}`);
  return ok();
}
