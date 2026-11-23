// Integration tests (real SQLite + local storage in .test-uploads): manual
// review + admin approval, blocks, reschedule, moderation, reports, media uploads.
import { existsSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { decideManualReview } from "@/server/admin/service";
import type { CurrentUser, VerifiedStudent } from "@/server/auth/guards";
import { requestBooking, sendMessage, transitionBooking } from "@/server/bookings/service";
import { campusListings, listingDetail, slotsForListing } from "@/server/listings/queries";
import { addListingMedia, moveListingMedia, removeListingMedia } from "@/server/media/service";
import { blockUser, unblockUser } from "@/server/safety/blocks";
import { createReport } from "@/server/safety/reports";
import { confirmAccountEmailCode, requestManualReview, startAccountEmailVerification } from "@/server/verification/service";

const load = (id: string) => db.user.findUniqueOrThrow({ where: { id }, include: { campus: true, verifiedCampus: true } }) as Promise<CurrentUser>;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1]);

let C: { id: string; timezone: string };
let provider: string, provider2: string, student: string, admin: string, listing: string, listing2: string;

beforeAll(async () => {
  C = await db.campus.create({ data: { slug: "gamma", name: "Gamma University", shortName: "Gamma", domains: { create: [{ domain: "gamma.edu" }] } } });
  const verified = (email: string) => ({
    email, schoolEmail: email, firstName: email.split("@")[0], passwordHash: "x", campusId: C.id, verifiedCampusId: C.id, studentVerifiedAt: new Date(),
    availability: { create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 0, endMinute: 24 * 60 })) },
  });
  provider = (await db.user.create({ data: verified("prov@gamma.edu") })).id;
  provider2 = (await db.user.create({ data: verified("prov2@gamma.edu") })).id;
  student = (await db.user.create({ data: verified("stu@gamma.edu") })).id;
  admin = (await db.user.create({ data: { email: "boss@servedu.test", firstName: "Boss", passwordHash: "x", isAdmin: true } })).id;
  const mk = (providerId: string, title: string) =>
    db.listing.create({ data: { providerId, campusId: C.id, title, category: "tech", short: "A test service here.", pricing: "FIXED", priceCents: 1000, locations: "campus" } });
  listing = (await mk(provider, "Gamma laptop help")).id;
  listing2 = (await mk(provider2, "Gamma photos")).id;
});

describe("manual review (no school email)", () => {
  it("needs a confirmed sign-in email, then an admin approves it", async () => {
    const u = await db.user.create({ data: { email: "newbie@gmail.com", firstName: "Newbie", passwordHash: "x", campusId: C.id } });
    let me = await load(u.id);
    expect((await requestManualReview(me, "I'm a transfer student, my email activates next week.")).ok).toBe(false);

    const sent = await startAccountEmailVerification(me);
    expect(sent.ok).toBe(true);
    expect((await confirmAccountEmailCode(me, sent.ok ? sent.devCode! : "")).ok).toBe(true);
    me = await load(u.id);
    expect(me.emailVerifiedAt).not.toBeNull();

    expect((await requestManualReview(me, "too short")).ok).toBe(false);
    expect((await requestManualReview(me, "I'm a transfer student, my email activates next week.")).ok).toBe(true);
    expect((await requestManualReview(me, "I'm a transfer student, my email activates next week.")).ok).toBe(false); // already pending

    const req = await db.manualVerificationRequest.findFirstOrThrow({ where: { userId: u.id } });
    const boss = await load(admin);
    expect((await decideManualReview(boss, req.id, "REJECT", "")).ok).toBe(false); // reason required
    expect((await decideManualReview(boss, req.id, "APPROVE", "Confirmed with registrar")).ok).toBe(true);
    expect((await decideManualReview(boss, req.id, "APPROVE", "again")).ok).toBe(false); // already handled

    me = await load(u.id);
    expect(me.verifiedCampusId).toBe(C.id);
    expect(me.studentVerificationMethod).toBe("MANUAL_REVIEW");
    expect(await db.moderationAction.count({ where: { adminId: admin, action: "APPROVE_MANUAL_REVIEW", targetId: u.id } })).toBe(1);
  });
});

describe("blocking", () => {
  it("hides each other's services and stops requests and messages", async () => {
    const s = (await load(student)) as VerifiedStudent;
    expect((await campusListings(C, s)).map((l) => l.id)).toContain(listing);

    const la = await db.listing.findUniqueOrThrow({ where: { id: listing } });
    const [slot] = await slotsForListing(la, C.timezone, 1);
    const booked = await requestBooking(s, { listingId: listing, startsAt: slot.toISOString(), location: "campus" });
    expect(booked.ok).toBe(true);
    const bookingId = booked.ok ? booked.id : "";

    // The provider blocks the student: hidden for the student too ("either way").
    await blockUser(await load(provider), student);
    expect((await campusListings(C, s)).map((l) => l.id)).not.toContain(listing);
    expect(await listingDetail(listing, C, s)).toBeNull();
    expect((await requestBooking(s, { listingId: listing, startsAt: slot.toISOString(), location: "campus" })).ok).toBe(false);
    expect((await sendMessage(s, bookingId, "hello?")).ok).toBe(false);
    // Guests and other students still see it.
    expect((await campusListings(C, null)).map((l) => l.id)).toContain(listing);

    await unblockUser(await load(provider), student);
    expect((await campusListings(C, s)).map((l) => l.id)).toContain(listing);
    expect((await sendMessage(s, bookingId, "hello again")).ok).toBe(true);
  });
});

describe("reschedule", () => {
  it("provider proposes one of their open times; customer accepts and the booking moves", async () => {
    const s = (await load(student)) as VerifiedStudent;
    const p = await load(provider2);
    const la = await db.listing.findUniqueOrThrow({ where: { id: listing2 } });
    const slots = await slotsForListing(la, C.timezone, 5);
    const r = await requestBooking(s, { listingId: listing2, startsAt: slots[0].toISOString(), location: "campus" });
    const id = r.ok ? r.id : "";

    expect((await transitionBooking(s, id, "propose", { startsAt: slots[2].toISOString() })).ok).toBe(false); // customer can't
    expect((await transitionBooking(p, id, "propose", { startsAt: new Date(Date.now() + 90_000).toISOString() })).ok).toBe(false); // not an open slot
    expect((await transitionBooking(p, id, "propose", { startsAt: slots[2].toISOString() })).ok).toBe(true);
    let b = await db.booking.findUniqueOrThrow({ where: { id } });
    expect(b.status).toBe("RESCHEDULE_PROPOSED");
    expect(b.proposedStartsAt?.getTime()).toBe(slots[2].getTime());

    expect((await transitionBooking(s, id, "accept_time")).ok).toBe(true);
    b = await db.booking.findUniqueOrThrow({ where: { id } });
    expect(b.status).toBe("ACCEPTED");
    expect(b.startsAt.getTime()).toBe(slots[2].getTime());
    expect(b.endsAt.getTime() - b.startsAt.getTime()).toBe(la.durationMins * 60_000);
    expect(b.proposedStartsAt).toBeNull();
  });
});

describe("moderation and reports", () => {
  it("pending or rejected listings are hidden from students", async () => {
    await db.listing.update({ where: { id: listing2 }, data: { moderation: "PENDING" } });
    expect((await campusListings(C, null)).map((l) => l.id)).not.toContain(listing2);
    // ...but the provider still sees their own listing.
    expect(await listingDetail(listing2, C, await load(provider2))).not.toBeNull();
    await db.listing.update({ where: { id: listing2 }, data: { moderation: "APPROVED" } });
  });

  it("reports need a visible target, and duplicates are rejected", async () => {
    const s = await load(student);
    expect((await createReport(s, { targetType: "LISTING", targetId: listing, reason: "SCAM" })).ok).toBe(true);
    expect((await createReport(s, { targetType: "LISTING", targetId: listing, reason: "SCAM" })).ok).toBe(false);
    expect((await createReport(s, { targetType: "USER", targetId: student, reason: "SAFETY" })).ok).toBe(false); // yourself
    expect((await createReport(s, { targetType: "LISTING", targetId: "nope", reason: "SAFETY" })).ok).toBe(false);
    expect((await createReport(s, { targetType: "USER", targetId: provider, reason: "OTHER", details: "" })).ok).toBe(false); // needs details
  });
});

describe("photos and videos", () => {
  it("only the owner can add; files are type-checked, ordered, and deleted from storage", async () => {
    const p = await load(provider);
    const other = await load(provider2);
    const file = (bytes: Uint8Array, name = "a.png") => new File([bytes as Uint8Array<ArrayBuffer>], name);

    expect((await addListingMedia(other, listing, { file: file(PNG) })).ok).toBe(false); // not yours
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
    expect((await addListingMedia(p, listing, { file: file(svg, "evil.png") })).ok).toBe(false); // renamed SVG

    const a = await addListingMedia(p, listing, { file: file(PNG), width: 1, height: 1 });
    const b = await addListingMedia(p, listing, { file: file(PNG) });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.media.url).toMatch(/^\/media\/listings\/[a-z0-9]+\/[\w-]+\.png$/);

    await moveListingMedia(p, b.media.id, "first");
    const card = (await campusListings(C, null)).find((l) => l.id === listing)!;
    expect(card.media.map((m) => m.id)).toEqual([b.media.id, a.media.id]);

    const row = await db.listingMedia.findUniqueOrThrow({ where: { id: a.media.id } });
    const onDisk = path.resolve(process.env.UPLOAD_DIR!, row.key);
    expect(existsSync(onDisk)).toBe(true);
    expect((await removeListingMedia(other, a.media.id)).ok).toBe(false);
    expect((await removeListingMedia(p, a.media.id)).ok).toBe(true);
    expect(existsSync(onDisk)).toBe(false);
  });

  it("caps a listing at 8 items", async () => {
    const p = await load(provider);
    for (let i = (await db.listingMedia.count({ where: { listingId: listing } })); i < 8; i++) {
      expect((await addListingMedia(p, listing, { file: new File([PNG], "x.png") })).ok).toBe(true);
    }
    const r = await addListingMedia(p, listing, { file: new File([PNG], "x.png") });
    expect(!r.ok && r.error).toMatch(/up to 8/);
  });
});
