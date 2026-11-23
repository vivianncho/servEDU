// Integration tests against a real (SQLite) database: school scoping,
// school-email verification, and the "verified students only" request gate.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { CurrentUser, VerifiedStudent } from "@/server/auth/guards";
import { bookingForParticipant, requestBooking } from "@/server/bookings/service";
import { campusListings, slotsForListing } from "@/server/listings/queries";
import { confirmSchoolEmailCode, startSchoolEmailVerification } from "@/server/verification/service";

const load = (id: string) => db.user.findUniqueOrThrow({ where: { id }, include: { campus: true, verifiedCampus: true } }) as Promise<CurrentUser>;
let A: { id: string; timezone: string }, B: { id: string; timezone: string };
let providerA: string, listingA: string, listingB: string, student: string;

beforeAll(async () => {
  A = await db.campus.create({ data: { slug: "a", name: "Alpha University", shortName: "Alpha", domains: { create: [{ domain: "alpha.edu" }] } } });
  B = await db.campus.create({ data: { slug: "b", name: "Beta College", shortName: "Beta", domains: { create: [{ domain: "beta.edu" }] } } });
  const verifiedAt = (c: { id: string }, email: string) => ({
    email, schoolEmail: email, firstName: email.split("@")[0], passwordHash: "x", campusId: c.id, verifiedCampusId: c.id, studentVerifiedAt: new Date(),
    availability: { create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 0, endMinute: 24 * 60 })) },
  });
  const pa = await db.user.create({ data: verifiedAt(A, "pa@alpha.edu") });
  const pb = await db.user.create({ data: verifiedAt(B, "pb@beta.edu") });
  providerA = pa.id;
  const listing = (providerId: string, campusId: string, title: string) =>
    db.listing.create({ data: { providerId, campusId, title, category: "tutoring", short: "A test service.", pricing: "FIXED", priceCents: 1000, locations: "campus" } });
  listingA = (await listing(pa.id, A.id, "Alpha tutoring")).id;
  listingB = (await listing(pb.id, B.id, "Beta tutoring")).id;
  student = (await db.user.create({ data: { email: "sam@gmail.com", firstName: "Sam", passwordHash: "x", campusId: A.id } })).id;
});

describe("school scoping", () => {
  it("only shows services from students verified at the chosen school", async () => {
    expect((await campusListings(A, null)).map((l) => l.title)).toEqual(["Alpha tutoring"]);
    expect((await campusListings(B, null)).map((l) => l.title)).toEqual(["Beta tutoring"]);
  });
});

describe("school email verification", () => {
  it("rejects emails from other schools, subdomains and non-school domains", async () => {
    const s = await load(student);
    const other = await startSchoolEmailVerification(s, "sam@beta.edu");
    expect(other.ok).toBe(false);
    expect(!other.ok && other.error).toMatch(/Beta College/);
    expect((await startSchoolEmailVerification(s, "sam@cs.alpha.edu")).ok).toBe(false);
    expect((await startSchoolEmailVerification(s, "sam@gmail.com")).ok).toBe(false);
  });

  it("blocks requests until verified, then verifies with the emailed code", async () => {
    let s = await load(student);
    expect(s.studentVerifiedAt).toBeNull();

    const sent = await startSchoolEmailVerification(s, "Sam@Alpha.edu");
    expect(sent.ok).toBe(true);
    const code = sent.ok ? sent.devCode! : "";
    expect(code).toMatch(/^\d{6}$/);

    expect((await startSchoolEmailVerification(s, "sam@alpha.edu")).ok).toBe(false); // resend cooldown
    const wrong = await confirmSchoolEmailCode(s, code === "000000" ? "111111" : "000000");
    expect(!wrong.ok && wrong.error).toMatch(/4 tries left/);

    expect((await confirmSchoolEmailCode(s, code)).ok).toBe(true);
    s = await load(student);
    expect(s.schoolEmail).toBe("sam@alpha.edu");
    expect(s.verifiedCampusId).toBe(A.id);
    expect(s.studentVerificationMethod).toBe("SCHOOL_EMAIL");
  });
});

describe("requesting a service", () => {
  it("only works for same-school listings, at an open time", async () => {
    const s = (await load(student)) as VerifiedStudent;
    const la = await db.listing.findUniqueOrThrow({ where: { id: listingA } });
    const [slot] = await slotsForListing(la, A.timezone, 1);

    const cross = await requestBooking(s, { listingId: listingB, startsAt: slot.toISOString(), location: "campus" });
    expect(!cross.ok && cross.error).toMatch(/isn't available at your school/);

    const badTime = await requestBooking(s, { listingId: listingA, startsAt: new Date(Date.now() + 60_000).toISOString(), location: "campus" });
    expect(badTime.ok).toBe(false);

    const ok = await requestBooking(s, { listingId: listingA, startsAt: slot.toISOString(), location: "campus", note: "Hi!" });
    expect(ok.ok).toBe(true);

    // Only the two participants can open it.
    const id = ok.ok ? ok.id : "";
    expect(await bookingForParticipant(s, id)).not.toBeNull();
    expect(await bookingForParticipant(await load(providerA), id)).not.toBeNull();
    const outsider = await db.user.create({ data: { email: "o@alpha.edu", firstName: "O", passwordHash: "x" } });
    expect(await bookingForParticipant(await load(outsider.id), id)).toBeNull();
  });

  it("hides a provider's services once they're no longer verified at that school", async () => {
    await db.user.update({ where: { id: providerA }, data: { verifiedCampusId: null, studentVerifiedAt: null } });
    expect(await campusListings(A, null)).toEqual([]);
  });
});
