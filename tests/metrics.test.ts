// Admin metrics: funnel and marketplace numbers come out right on a small seeded database.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { marketplaceMetrics } from "@/server/admin/service";

beforeAll(async () => {
  const c = await db.campus.create({ data: { slug: "metric", name: "Metric University", shortName: "Metric", domains: { create: [{ domain: "metric.edu" }] } } });
  const mk = (email: string, extra = {}) => db.user.create({ data: { email, firstName: email[0], passwordHash: "x", campusId: c.id, ...extra } });
  const v = { verifiedCampusId: c.id, studentVerifiedAt: new Date(), onboardedAt: new Date() };
  const p = await mk("p@metric.edu", { ...v, schoolEmail: "p@metric.edu" });
  const a = await mk("a@metric.edu", { ...v, schoolEmail: "a@metric.edu" });
  const b = await mk("b@metric.edu", { ...v, schoolEmail: "b@metric.edu" });
  await mk("n@gmail.com");
  const l = await db.listing.create({ data: { providerId: p.id, campusId: c.id, title: "Tutoring", category: "tutoring", short: "x", pricing: "FIXED", priceCents: 2000 } });
  const book = (customerId: string, status: string) =>
    db.booking.create({ data: { listingId: l.id, customerId, providerId: p.id, status, startsAt: new Date(), endsAt: new Date(), location: "campus", pricing: "FIXED", priceCents: 2000 } });
  const done = await book(a.id, "COMPLETED");
  await book(a.id, "ACCEPTED");
  await book(b.id, "DECLINED");
  await db.review.create({ data: { bookingId: done.id, authorId: a.id, rating: 5 } });
  await db.payment.create({ data: { bookingId: done.id, provider: "fake", amountCents: 2000, status: "RELEASED" } });
});

describe("marketplace metrics", () => {
  it("counts the funnel, bookings, repeat customers, reviews and payouts", async () => {
    const m = await marketplaceMetrics();
    expect(m.funnel.map((f) => f.step)).toEqual(["Signed up", "Finished onboarding", "Verified as a student", "Booked a service"]);
    expect(m.funnel[0].n).toBeGreaterThanOrEqual(4);
    expect(m.funnel[3].n).toBeGreaterThanOrEqual(2);
    expect(m.repeat.repeatCustomers).toBeGreaterThanOrEqual(1);
    expect(m.bookings.total).toBeGreaterThanOrEqual(3);
    expect(m.reviews.avg).not.toBeNull();
    expect(m.money.releasedCents).toBeGreaterThanOrEqual(2000);
  });
});
