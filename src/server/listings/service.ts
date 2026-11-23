import { z } from "zod";
import { db } from "@/lib/db";
import { CATEGORY_KEYS, LOCATION_KEYS, PRICING_TYPES } from "@/lib/catalog";
import { err, ok, type Result } from "@/lib/result";
import type { CurrentUser, VerifiedStudent } from "@/server/auth/guards";
import { moderationAfterEdit } from "./moderation";
import { visibleAt } from "./queries";

export const listingInput = z
  .object({
    title: z.string().trim().min(3, "Title is too short.").max(60),
    tagline: z.string().trim().max(40).default(""),
    category: z.enum(CATEGORY_KEYS as [string, ...string[]], { message: "Pick a category." }),
    short: z.string().trim().min(10, "Describe the service in a sentence or two.").max(240),
    includes: z.string().trim().max(600).default(""),
    provides: z.string().trim().max(600).default(""),
    pricing: z.enum(PRICING_TYPES),
    price: z.string().trim().default(""),
    durationMins: z.coerce.number().int().min(15).max(12 * 60),
    durationNote: z.string().trim().max(40).default(""),
    locations: z.array(z.enum(LOCATION_KEYS as [string, ...string[]])).min(1, "Pick at least one location."),
    policy: z.string().trim().max(200).default(""),
  })
  .transform((v, ctx) => {
    let priceCents: number | null = null;
    if (v.pricing !== "QUOTE") {
      const n = Number(v.price.replace(/[$,]/g, ""));
      if (!Number.isFinite(n) || n <= 0 || n > 5000) {
        ctx.addIssue({ code: "custom", message: "Enter a price between $1 and $5,000." });
        return z.NEVER;
      }
      priceCents = Math.round(n * 100);
    }
    return { ...v, priceCents };
  });

const fields = (v: z.output<typeof listingInput>) => ({
  title: v.title,
  tagline: v.tagline,
  category: v.category,
  short: v.short,
  includes: v.includes,
  provides: v.provides,
  pricing: v.pricing,
  priceCents: v.priceCents,
  durationMins: v.durationMins,
  durationNote: v.durationNote,
  locations: v.locations.join(","),
  policy: v.policy,
});

/** Listings always belong to the provider's verified campus. */
export async function createListing(user: VerifiedStudent, input: unknown): Promise<Result<{ id: string; moderation: string }>> {
  const parsed = listingInput.safeParse(input);
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Check the form.");
  const listing = await db.listing.create({
    data: {
      ...fields(parsed.data),
      providerId: user.id,
      campusId: user.verifiedCampusId,
      hue: Math.floor(Math.random() * 360),
      moderation: moderationAfterEdit(),
    },
  });
  return ok({ id: listing.id, moderation: listing.moderation });
}

/** Edit your own listing. Edits go back through moderation unless auto-approve is on. */
export async function updateListing(user: CurrentUser, listingId: string, input: unknown): Promise<Result<{ moderation: string }>> {
  const parsed = listingInput.safeParse(input);
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Check the form.");
  const moderation = moderationAfterEdit();
  const r = await db.listing.updateMany({
    where: { id: listingId, providerId: user.id, status: { not: "DEACTIVATED" } },
    data: { ...fields(parsed.data), moderation, moderationNote: "" },
  });
  return r.count ? ok({ moderation }) : err("Listing not found.");
}

/** The provider's own listing with its media, for the edit page. */
export function ownListing(user: CurrentUser, listingId: string) {
  return db.listing.findFirst({
    where: { id: listingId, providerId: user.id, status: { not: "DEACTIVATED" } },
    include: { media: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] } },
  });
}

export async function setListingStatus(user: CurrentUser, listingId: string, status: "ACTIVE" | "PAUSED"): Promise<Result> {
  const r = await db.listing.updateMany({ where: { id: listingId, providerId: user.id, status: { in: ["ACTIVE", "PAUSED"] } }, data: { status } });
  return r.count ? ok() : err("Listing not found.");
}

const windowInput = z
  .object({
    days: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Pick at least one day."),
    start: z.string().regex(/^\d\d:\d\d$/),
    end: z.string().regex(/^\d\d:\d\d$/),
  })
  .refine((v) => v.start < v.end, "End time must be after start time.");

const toMinutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);

/** Replace the provider's weekly availability with one window on the chosen days. */
export async function setAvailability(user: VerifiedStudent, input: unknown): Promise<Result> {
  const parsed = windowInput.safeParse(input);
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Check the form.");
  const { days, start, end } = parsed.data;
  await db.$transaction([
    db.availabilityWindow.deleteMany({ where: { providerId: user.id } }),
    db.availabilityWindow.createMany({
      data: [...new Set(days)].map((weekday) => ({ providerId: user.id, weekday, startMinute: toMinutes(start), endMinute: toMinutes(end) })),
    }),
  ]);
  return ok();
}

/** Save / unsave. Saving never notifies the provider. */
export async function setSaved(user: CurrentUser, campusId: string, listingId: string, saved: boolean): Promise<Result> {
  if (!saved) {
    await db.savedListing.deleteMany({ where: { userId: user.id, listingId } });
    return ok();
  }
  const listing = await db.listing.findFirst({ where: { AND: [{ id: listingId }, visibleAt(campusId, user.id)] }, select: { id: true } });
  if (!listing) return err("That service isn't available at your school.");
  await db.savedListing.upsert({ where: { userId_listingId: { userId: user.id, listingId } }, create: { userId: user.id, listingId }, update: {} });
  return ok();
}
