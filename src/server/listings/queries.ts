import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { splitList } from "@/lib/catalog";
import { toMediaView } from "@/lib/media";
import type { ListingCard } from "@/lib/types";
import type { CurrentUser } from "@/server/auth/guards";
import { availabilityLabel, openSlots, type Interval, type Window } from "@/server/bookings/slots";
import { notBlockedWith } from "@/server/safety/blocks";

/**
 * The one rule for "who can see this listing": it is active and approved by
 * moderation, it belongs to the campus, its provider is an active student
 * verified at that same campus, and (for a signed-in viewer) neither of them has
 * blocked the other. Everything that lists or opens listings goes through this.
 */
export function visibleAt(campusId: string, viewerId?: string | null): Prisma.ListingWhereInput {
  return {
    campusId,
    status: "ACTIVE",
    moderation: "APPROVED",
    provider: { status: "ACTIVE", verifiedCampusId: campusId, studentVerifiedAt: { not: null }, ...(viewerId && notBlockedWith(viewerId)) },
  };
}

const providerSelect = { id: true, firstName: true, lastInitial: true, avatarHue: true, avatarKey: true, studentVerificationMethod: true } as const;
const mediaInclude = { orderBy: [{ position: "asc" as const }, { createdAt: "asc" as const }] } satisfies Prisma.Listing$mediaArgs;

/** Availability inputs for a set of providers: weekly windows + accepted bookings. */
async function scheduleFor(providerIds: string[]) {
  const [windows, busy] = await Promise.all([
    db.availabilityWindow.findMany({ where: { providerId: { in: providerIds } } }),
    db.booking.findMany({
      where: { providerId: { in: providerIds }, status: "ACCEPTED", endsAt: { gt: new Date() } },
      select: { providerId: true, startsAt: true, endsAt: true },
    }),
  ]);
  const w = new Map<string, Window[]>();
  const b = new Map<string, Interval[]>();
  for (const x of windows) w.set(x.providerId, [...(w.get(x.providerId) ?? []), x]);
  for (const x of busy) b.set(x.providerId, [...(b.get(x.providerId) ?? []), x]);
  return { windowsOf: (id: string) => w.get(id) ?? [], busyOf: (id: string) => b.get(id) ?? [] };
}

export async function slotsForListing(listing: { providerId: string; durationMins: number }, tz: string, limit = 12) {
  const { windowsOf, busyOf } = await scheduleFor([listing.providerId]);
  return openSlots({ windows: windowsOf(listing.providerId), busy: busyOf(listing.providerId), durationMins: listing.durationMins, tz, limit });
}

type ListingRow = Prisma.ListingGetPayload<{ include: { provider: { select: typeof providerSelect }; media: true } }>;

/** Attach computed ratings, counts, saved state and availability. */
async function toCards(rows: ListingRow[], viewer: CurrentUser | null, tz: string): Promise<ListingCard[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [reviews, completed, saved, schedule] = await Promise.all([
    db.review.findMany({ where: { hidden: false, booking: { listingId: { in: ids } } }, select: { rating: true, booking: { select: { listingId: true } } } }),
    db.booking.groupBy({ by: ["listingId"], where: { listingId: { in: ids }, status: "COMPLETED" }, _count: true }),
    viewer ? db.savedListing.findMany({ where: { userId: viewer.id, listingId: { in: ids } }, select: { listingId: true } }) : [],
    scheduleFor([...new Set(rows.map((r) => r.providerId))]),
  ]);
  const ratings = new Map<string, number[]>();
  for (const r of reviews) ratings.set(r.booking.listingId, [...(ratings.get(r.booking.listingId) ?? []), r.rating]);
  const done = new Map(completed.map((c) => [c.listingId, c._count]));
  const savedIds = new Set(saved.map((s) => s.listingId));
  const interests = new Set(splitList(viewer?.interests ?? "", ","));

  return rows.map((l) => {
    const rs = ratings.get(l.id);
    const first = openSlots({ windows: schedule.windowsOf(l.providerId), busy: schedule.busyOf(l.providerId), durationMins: l.durationMins, tz, limit: 1 })[0];
    return {
      id: l.id,
      title: l.title,
      category: l.category,
      short: l.short,
      pricing: l.pricing,
      priceCents: l.priceCents,
      hue: l.hue,
      provider: l.provider,
      media: l.media.map(toMediaView),
      rating: rs?.length ? { avg: rs.reduce((a, b) => a + b, 0) / rs.length, count: rs.length } : null,
      completed: done.get(l.id) ?? 0,
      saved: savedIds.has(l.id),
      availability: availabilityLabel(first, tz),
      interestMatch: interests.has(l.category),
      createdAt: l.createdAt.toISOString(),
    };
  });
}

/**
 * Discover order (transparent and deterministic): interest matches first, then
 * providers with an opening this week, then newest.
 */
export function feedOrder(a: ListingCard, b: ListingCard) {
  const open = (c: ListingCard) => (/today|this week/.test(c.availability) ? 1 : 0);
  return Number(b.interestMatch) - Number(a.interestMatch) || open(b) - open(a) || b.createdAt.localeCompare(a.createdAt);
}

/** Every service at a campus, excluding the viewer's own listings. */
export async function campusListings(campus: { id: string; timezone: string }, viewer: CurrentUser | null) {
  const rows = await db.listing.findMany({
    where: { AND: [visibleAt(campus.id, viewer?.id), viewer ? { NOT: { providerId: viewer.id } } : {}] },
    include: { provider: { select: providerSelect }, media: mediaInclude },
    orderBy: { createdAt: "desc" },
  });
  return (await toCards(rows, viewer, campus.timezone)).sort(feedOrder);
}

/**
 * "Following": services from providers you've saved or booked before (newest first).
 * There's no separate follow button; your activity is the follow.
 */
export async function followingListings(campus: { id: string; timezone: string }, viewer: CurrentUser) {
  const [saved, booked] = await Promise.all([
    db.savedListing.findMany({ where: { userId: viewer.id }, select: { listing: { select: { providerId: true } } } }),
    db.booking.findMany({ where: { customerId: viewer.id }, select: { providerId: true }, distinct: ["providerId"] }),
  ]);
  const ids = [...new Set([...saved.map((s) => s.listing.providerId), ...booked.map((b) => b.providerId)])].filter((id) => id !== viewer.id);
  if (!ids.length) return [];
  const rows = await db.listing.findMany({
    where: { AND: [visibleAt(campus.id, viewer.id), { providerId: { in: ids } }] },
    include: { provider: { select: providerSelect }, media: mediaInclude },
    orderBy: { createdAt: "desc" },
  });
  return toCards(rows, viewer, campus.timezone);
}

export async function savedListings(viewer: CurrentUser, campus: { id: string; timezone: string }) {
  const rows = await db.listing.findMany({
    where: { AND: [visibleAt(campus.id, viewer.id), { saved: { some: { userId: viewer.id } } }] },
    include: { provider: { select: providerSelect }, media: mediaInclude },
  });
  return toCards(rows, viewer, campus.timezone);
}

/** Listing detail. Visible if it's at the viewer's campus, or it's the viewer's own. */
export async function listingDetail(id: string, campus: { id: string; timezone: string } | null, viewer: CurrentUser | null) {
  const or: Prisma.ListingWhereInput[] = [];
  if (campus) or.push(visibleAt(campus.id, viewer?.id));
  if (viewer) or.push({ providerId: viewer.id });
  if (!or.length) return null;

  const row = await db.listing.findFirst({
    where: { id, OR: or },
    include: { provider: { select: { ...providerSelect, year: true, major: true, verifiedCampusId: true } }, campus: true, media: mediaInclude },
  });
  if (!row) return null;
  const [card] = await toCards([row], viewer, row.campus.timezone);
  const [reviews, slots] = await Promise.all([
    db.review.findMany({
      where: { hidden: false, booking: { listingId: id } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, rating: true, body: true, createdAt: true, authorId: true, author: { select: { firstName: true } } },
    }),
    slotsForListing(row, row.campus.timezone, 4),
  ]);
  return { listing: row, card, reviews, slots, isOwn: viewer?.id === row.providerId };
}

/**
 * Provider page. Hidden entirely if the provider blocked the viewer. If the
 * viewer blocked the provider, the page loads (so they can unblock) but shows
 * no services.
 */
export async function providerProfile(providerId: string, campus: { id: string; timezone: string }, viewer: CurrentUser | null) {
  const provider = await db.user.findFirst({
    where: {
      id: providerId, status: "ACTIVE", verifiedCampusId: campus.id,
      ...(viewer && { blocksMade: { none: { blockedId: viewer.id } } }),
    },
    select: { ...providerSelect, year: true, major: true, bio: true },
  });
  if (!provider) return null;
  const rows = await db.listing.findMany({
    where: { AND: [visibleAt(campus.id, viewer?.id), { providerId }] },
    include: { provider: { select: providerSelect }, media: mediaInclude },
    orderBy: { createdAt: "desc" },
  });
  const cards = await toCards(rows, viewer, campus.timezone);
  const count = cards.reduce((a, c) => a + (c.rating?.count ?? 0), 0);
  const avg = count ? cards.reduce((a, c) => a + (c.rating ? c.rating.avg * c.rating.count : 0), 0) / count : null;
  const completed = cards.reduce((a, c) => a + c.completed, 0);
  return { provider, cards, stats: { avg, count, completed } };
}
