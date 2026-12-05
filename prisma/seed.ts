/* Development seed. Wipes and refills the local database with clearly fictional
 * campuses, students and services (ported from prototype/index.html).
 * Every rating shown in the app is computed from the review rows created here. */
import { PrismaClient } from "@prisma/client";
import { zonedParts, zonedToUtc } from "../src/server/bookings/slots";
import { getStorage } from "../src/server/storage";
import { CAMPUSES } from "./campuses";
import { upsertRealSchools } from "./schools";
import { readFile } from "node:fs/promises";
import path from "node:path";

const db = new PrismaClient();

type P = { key: string; campus: string; first: string; last: string; hue: number; year: string; major: string; bio: string; days: number[]; from: number; to: number };
type L = { p: string; cat: string; title: string; tagline?: string; photos?: string[]; pricing: string; cents: number | null; mins: number; note?: string; locs: string[]; short: string; includes: string[]; provides: string[]; policy: string; hue: number };

const PROVIDERS: P[] = [
  // Demo University: the people and services from the Figma screens.
  { key: "maya", campus: "demo-university", first: "Maya", last: "O", hue: 330, year: "Class of '27", major: "", bio: "Your campus braid bestie. I'm a junior who loves neat parts, healthy hair and an easy getting-ready routine. Let's find your next look.", days: [4, 5, 6, 0], from: 10, to: 20 },
  { key: "aisha", campus: "demo-university", first: "Aisha", last: "K", hue: 290, year: "Senior", major: "Design", bio: "Gel-X, structured gel and simple nail art from a clean station in my residence hall.", days: [1, 2, 4, 6], from: 11, to: 19 },
  { key: "theo", campus: "demo-university", first: "Theo", last: "B", hue: 190, year: "Senior", major: "Film", bio: "Grad photos, portraits and club events. Edited gallery within 5 days.", days: [0, 1, 2, 3, 4, 5, 6], from: 8, to: 20 },
  { key: "leo", campus: "demo-university", first: "Leo", last: "N", hue: 160, year: "Junior", major: "Math", bio: "Math TA for Calc II. I focus on how to set up problems so exams feel less scary.", days: [1, 2, 3, 4, 0], from: 15, to: 22 },
  { key: "marcus", campus: "demo-university", first: "Marcus", last: "T", hue: 215, year: "Sophomore", major: "Business", bio: "Fades, tapers, lineups and beard trims. Clippers sanitized between every cut.", days: [1, 2, 3, 4, 5], from: 12, to: 20 },
  { key: "sofia", campus: "demo-university", first: "Sofia", last: "R", hue: 20, year: "Junior", major: "Nutrition", bio: "Birthday cakes, cupcakes and grad-party desserts. I list every allergen in each order.", days: [6], from: 10, to: 16 },
  { key: "danielle", campus: "demo-university", first: "Danielle", last: "M", hue: 260, year: "Senior", major: "Economics", bio: "Interned in recruiting last summer. Practice interviews the way recruiters actually run them.", days: [1, 3], from: 17, to: 21 },
  { key: "leila", campus: "demo-university", first: "Leila", last: "H", hue: 350, year: "Junior", major: "Theatre", bio: "Stage and event makeup. I bring my own kit and clean brushes for every client.", days: [4, 5, 6], from: 12, to: 20 },
  { key: "tyler", campus: "sample-state", first: "Tyler", last: "B", hue: 40, year: "Sophomore", major: "Kinesiology", bio: "Two of us, one hand truck, lots of stairs experience. Move-in, move-out and storage runs.", days: [5, 6, 0], from: 9, to: 17 },
  { key: "andre", campus: "sample-state", first: "Andre", last: "W", hue: 100, year: "Senior", major: "Culinary Arts", bio: "Five balanced lunches, ready Sunday evening. Menu changes weekly.", days: [0], from: 16, to: 19 },
  { key: "grace", campus: "sample-state", first: "Grace", last: "P", hue: 300, year: "Sophomore", major: "Fashion Merchandising", bio: "Hems, taking in waists, button and zipper fixes.", days: [1, 3, 5], from: 14, to: 19 },
  { key: "kenji", campus: "example-tech", first: "Kenji", last: "N", hue: 230, year: "Freshman", major: "Computer Science", bio: "I fix slow laptops, set up printers and help with Wi-Fi headaches.", days: [1, 2, 3, 4, 5], from: 18, to: 22 },
  { key: "mira", campus: "example-tech", first: "Mira", last: "C", hue: 140, year: "Junior", major: "Mechanical Engineering", bio: "Certified group fitness instructor. Strength basics for people who feel lost in the gym.", days: [1, 3, 5], from: 7, to: 11 },
];

const LISTINGS: L[] = [
  { p: "maya", cat: "hair", title: "Medium knotless braids", tagline: "A little hair magic", pricing: "STARTING_AT", cents: 9500, mins: 240, note: "4 hours", locs: ["provider", "customer", "campus"], short: "Lightweight, long-lasting braids. Your next good-hair era starts here.", includes: ["Braiding service", "Parting and edge styling", "Ends sealed"], provides: ["Hair extensions (about 3 packs)", "Freshly washed and blow-dried hair"], policy: "Free cancellation up to 24 hours before.", hue: 330, photos: ["braids-1", "braids-2", "braids-3", "braids-4"] },
  { p: "maya", cat: "hair", title: "Boho knotless braids", tagline: "Effortless, with curls", pricing: "STARTING_AT", cents: 12000, mins: 300, note: "5 hours", locs: ["provider", "customer"], short: "Knotless braids with loose curly pieces throughout for a soft boho look.", includes: ["Braiding service", "Curly pieces placed throughout"], provides: ["Braiding hair and curly hair"], policy: "Free cancellation up to 24 hours before.", hue: 340, photos: ["braids-4", "braids-3"] },
  { p: "aisha", cat: "nails", title: "Gel-X manicure", tagline: "Clean sets, any shape", pricing: "FIXED", cents: 4500, mins: 90, note: "90 minutes", locs: ["provider", "campus"], short: "Gel-X extensions in any length and shape. Simple art included.", includes: ["Prep and cuticle care", "Gel-X extensions", "One accent nail"], provides: [], policy: "Free cancellation up to 12 hours before.", hue: 290, photos: ["gelx-1"] },
  { p: "theo", cat: "photography", title: "Grad photo session", tagline: "Your big-day photos", pricing: "STARTING_AT", cents: 8000, mins: 60, locs: ["campus"], short: "One hour around campus, two outfit changes, 25 edited photos.", includes: ["1-hour shoot", "25 edited photos", "Online gallery"], provides: ["Outfits and props"], policy: "Reschedule free for weather.", hue: 190, photos: ["grad-1"] },
  { p: "leo", cat: "tutoring", title: "Calculus, made clear", tagline: "Exams, less scary", pricing: "HOURLY", cents: 2500, mins: 60, locs: ["campus", "remote"], short: "Homework walkthroughs and exam prep for Calc I and II. Library study rooms or video call.", includes: ["Problem set walkthrough", "Practice problems to keep"], provides: ["Your syllabus and current problem set"], policy: "Free cancellation up to 6 hours before.", hue: 160, photos: ["calc-1"] },
  { p: "marcus", cat: "hair", title: "Fades & lineups", pricing: "FIXED", cents: 2000, mins: 45, locs: ["provider", "campus"], short: "Skin, low, mid or high fades with a clean lineup. Beard trim on request.", includes: ["Cut and lineup", "Neck shave"], provides: [], policy: "Free cancellation up to 3 hours before.", hue: 215 },
  { p: "sofia", cat: "food", title: "Custom celebration cakes", pricing: "QUOTE", cents: null, mins: 30, note: "Order 3 days ahead", locs: ["campus"], short: "Birthday and party cakes to your theme. Price depends on size, layers and decoration.", includes: ["Design consultation", "Cake and box", "Allergen list"], provides: ["Your theme or reference photos"], policy: "Free cancellation up to 48 hours before.", hue: 20 },
  { p: "danielle", cat: "career", title: "Mock interviews", pricing: "FIXED", cents: 1500, mins: 30, locs: ["remote", "campus"], short: "A 30-minute practice interview with feedback on your stories and answers.", includes: ["Practice interview", "Written feedback"], provides: ["A job posting you're applying to"], policy: "Free cancellation up to 12 hours before.", hue: 260 },
  { p: "leila", cat: "makeup", title: "Formal & event makeup", pricing: "STARTING_AT", cents: 4000, mins: 60, locs: ["provider", "customer"], short: "Soft glam to full glam for formals, galas and photos. Lashes included.", includes: ["Full face", "Strip lashes"], provides: ["Inspiration photos"], policy: "Free cancellation up to 24 hours before.", hue: 350 },
  { p: "tyler", cat: "moving", title: "Move-out help (2 people)", pricing: "HOURLY", cents: 3000, mins: 120, note: "2-hour minimum", locs: ["customer"], short: "Two students, one hand truck. Dorm-to-storage, apartment moves and furniture pickup.", includes: ["Two helpers", "Hand truck and moving blankets"], provides: ["Packed boxes", "Vehicle if moving off campus"], policy: "Free cancellation up to 24 hours before.", hue: 40 },
  { p: "andre", cat: "mealprep", title: "Weekly meal prep (5 lunches)", pricing: "STARTING_AT", cents: 6000, mins: 30, note: "Ready Sunday 6 PM", locs: ["campus"], short: "Five balanced lunches with protein, grain and vegetables. Vegetarian option available.", includes: ["5 meals in reusable containers", "Ingredient and allergen list"], provides: ["Containers returned the next week"], policy: "Order by Thursday 9 PM.", hue: 100 },
  { p: "grace", cat: "alterations", title: "Hems & alterations", pricing: "STARTING_AT", cents: 1200, mins: 30, note: "2–3 day turnaround", locs: ["provider", "campus"], short: "Pant and dress hems, taking in waists, buttons and zipper fixes.", includes: ["Fitting with pins", "Sewing and pressing"], provides: ["The garment", "Shoes you'll wear, for hems"], policy: "Free cancellation before the fitting.", hue: 300 },
  { p: "kenji", cat: "tech", title: "Laptop tune-up", pricing: "FIXED", cents: 2500, mins: 60, locs: ["campus", "remote"], short: "Cleanup of startup apps, updates, malware scan and backup setup. Mac or Windows.", includes: ["Speed cleanup", "Updates and malware scan", "Backup setup"], provides: ["Your laptop and charger"], policy: "Free cancellation anytime before.", hue: 230 },
  { p: "mira", cat: "fitness", title: "Gym confidence sessions", pricing: "HOURLY", cents: 2000, mins: 60, locs: ["campus"], short: "Learn the big lifts with good form and leave with a simple 3-day plan.", includes: ["Form coaching", "Written 3-day plan"], provides: ["Gym access", "Water"], policy: "Free cancellation up to 6 hours before.", hue: 140 },
];

// [listing title, rating, reviewer first name, days ago, text]. The Figma
// services above are "New provider" (no reviews), as in the design.
const REVIEWS: [string, number, string, number, string][] = [
  ["Fades & lineups", 5, "Chris", 9, "Best fade I've had since getting here."],
  ["Fades & lineups", 5, "Devon", 30, "Quick, clean and fair price."],
  ["Custom celebration cakes", 5, "Olivia", 25, "Our club's birthday cake was gone in ten minutes."],
  ["Custom celebration cakes", 4, "Ethan", 70, "Tasted amazing, a little smaller than I expected."],
  ["Formal & event makeup", 5, "Sara", 16, "Lasted all night at formal."],
  ["Formal & event makeup", 5, "Imani", 42, "Matched my shade perfectly."],
  ["Mock interviews", 5, "Kayla", 20, "Felt so much calmer in my real interview."],
  ["Move-out help (2 people)", 5, "Rachel", 80, "Moved my whole dorm in under two hours."],
  ["Move-out help (2 people)", 4, "Max", 82, "Strong and careful with my mini fridge."],
  ["Weekly meal prep (5 lunches)", 5, "Ben", 13, "Saved me during midterms."],
  ["Weekly meal prep (5 lunches)", 5, "Nia", 27, "The vegetarian option is actually filling."],
];

/** Photos cropped from the Figma export (prisma/demo-photos). Replace with full-size originals any time. */
const PHOTO_DIR = path.join(process.cwd(), "prisma", "demo-photos");
async function photo(name: string): Promise<Buffer | null> {
  for (const ext of ["jpg", "jpeg", "png", "webp"]) {
    try {
      return await readFile(path.join(PHOTO_DIR, `${name}.${ext}`));
    } catch {}
  }
  return null;
}
const extOf = (b: Buffer) => (b[0] === 0xff ? "jpg" : b[0] === 0x89 ? "png" : "webp");

const DAY = 86_400_000;

/** A wall-clock time `days` from today in a campus timezone. */
function at(days: number, hour: number, tz: string) {
  const p = zonedParts(new Date(Date.now() + days * DAY), tz);
  return zonedToUtc(p.y, p.mo, p.d, hour * 60, tz);
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed demo data in production.");

  // Wipe (children first).
  const oldMedia = await db.listingMedia.findMany({ select: { key: true, posterKey: true } });
  await Promise.all(oldMedia.flatMap((m) => [getStorage().remove(m.key), m.posterKey ? getStorage().remove(m.posterKey) : null]));
  await db.$transaction([
    db.payment.deleteMany(), db.moderationAction.deleteMany(), db.report.deleteMany(), db.block.deleteMany(), db.manualVerificationRequest.deleteMany(),
    db.review.deleteMany(), db.message.deleteMany(), db.booking.deleteMany(), db.savedListing.deleteMany(), db.listingMedia.deleteMany(),
    db.availabilityWindow.deleteMany(), db.listing.deleteMany(), db.emailVerification.deleteMany(), db.session.deleteMany(),
    db.user.deleteMany(), db.campusDomain.deleteMany(), db.campus.deleteMany(),
  ]);

  const campus: Record<string, { id: string; timezone: string; domain: string }> = {};
  for (const c of CAMPUSES) {
    const row = await db.campus.create({ data: { slug: c.slug, name: c.name, shortName: c.shortName, city: c.city, timezone: c.timezone, colorPrimary: c.colorPrimary, colorAccent: c.colorAccent, domains: { create: c.domains.map((domain) => ({ domain })) } } });
    campus[c.slug] = { id: row.id, timezone: c.timezone, domain: c.domains[0] };
    const img = await photo(`campus-${c.slug}`);
    if (img) {
      const key = `campuses/${row.id}/photo.${extOf(img)}`;
      await getStorage().put(key, img);
      await db.campus.update({ where: { id: row.id }, data: { imageKey: key } });
    }
  }

  await upsertRealSchools(db);

  const onboardedAt = new Date();
  const verifiedStudent = (slug: string, first: string, local: string) => {
    const c = campus[slug];
    const email = `${local}@${c.domain}`;
    return { email, schoolEmail: email, emailVerifiedAt: new Date(), onboardedAt, firstName: first, campusId: c.id, verifiedCampusId: c.id, studentVerifiedAt: new Date(), studentVerificationMethod: "SCHOOL_EMAIL" };
  };

  const prov: Record<string, string> = {};
  for (const p of PROVIDERS) {
    const u = await db.user.create({
      data: {
        ...verifiedStudent(p.campus, p.first, p.first.toLowerCase()),
        lastInitial: p.last, year: p.year, major: p.major, bio: p.bio, avatarHue: p.hue,
        payoutAccountId: `fake_acct_${p.key}`, payoutsEnabled: true, providerMode: true, // test payouts (dev only)
        availability: { create: p.days.map((weekday) => ({ weekday, startMinute: p.from * 60, endMinute: p.to * 60 })) },
      },
    });
    prov[p.key] = u.id;
  }

  const listing: Record<string, { id: string; providerId: string; campus: string; pricing: string; cents: number | null; mins: number }> = {};
  for (const [i, l] of LISTINGS.entries()) {
    const p = PROVIDERS.find((x) => x.key === l.p)!;
    const row = await db.listing.create({
      data: {
        providerId: prov[l.p], campusId: campus[p.campus].id, category: l.cat, title: l.title, tagline: l.tagline ?? "", short: l.short,
        includes: l.includes.join("\n"), provides: l.provides.join("\n"), pricing: l.pricing, priceCents: l.cents,
        durationMins: l.mins, durationNote: l.note ?? "", locations: l.locs.join(","), policy: l.policy, hue: l.hue,
        createdAt: new Date(Date.now() - i * DAY), // first listed = newest = first in Discover
      },
    });
    listing[l.title] = { id: row.id, providerId: row.providerId, campus: p.campus, pricing: l.pricing, cents: l.cents, mins: l.mins };
  }

  // Gallery photos (from the Figma export) and provider avatars.
  let mediaCount = 0;
  for (const l of LISTINGS) {
    for (const [k, name] of (l.photos ?? []).entries()) {
      const img = await photo(name);
      if (!img) continue;
      const key = `listings/${listing[l.title].id}/${name}-${k}.${extOf(img)}`;
      await getStorage().put(key, img);
      await db.listingMedia.create({ data: { listingId: listing[l.title].id, kind: "IMAGE", key, mime: `image/${extOf(img) === "jpg" ? "jpeg" : extOf(img)}`, bytes: img.length, position: k } });
      mediaCount++;
    }
  }
  const setAvatar = async (userId: string, name: string) => {
    const img = await photo(name);
    if (!img) return;
    const key = `avatars/${userId.toLowerCase()}/${name}.${extOf(img)}`;
    await getStorage().put(key, img);
    await db.user.update({ where: { id: userId }, data: { avatarKey: key } });
  };
  await setAvatar(prov["maya"], "avatar-maya");

  // Reviews: each comes from a real (fictional) customer with a completed booking.
  for (const [title, rating, first, daysAgo, body] of REVIEWS) {
    const l = listing[title];
    const c = campus[l.campus];
    const customer = await db.user.upsert({
      where: { email: `${first.toLowerCase()}@${c.domain}` },
      update: {},
      create: { ...verifiedStudent(l.campus, first, first.toLowerCase()), avatarHue: (first.length * 47) % 360 },
    });
    const startsAt = at(-daysAgo, 14, c.timezone);
    await db.booking.create({
      data: {
        listingId: l.id, customerId: customer.id, providerId: l.providerId, status: "COMPLETED", startsAt,
        endsAt: new Date(startsAt.getTime() + l.mins * 60_000), location: "campus", pricing: l.pricing, priceCents: l.cents,
        review: { create: { authorId: customer.id, rating, body, createdAt: new Date(startsAt.getTime() + DAY) } },
      },
    });
  }

  // Demo student "Jordan" (the user in the Figma screens): customer and, with
  // Provider mode on, a provider with a resume-review listing.
  const demo = campus["demo-university"];
  const jordan = await db.user.create({
    data: {
      ...verifiedStudent("demo-university", "Jordan", "jordan"), year: "Sophomore", interests: "hair,photography,tutoring", avatarHue: 35,
      payoutAccountId: "fake_acct_jordan", payoutsEnabled: true,
      availability: { create: [1, 3, 5].map((weekday) => ({ weekday, startMinute: 15 * 60, endMinute: 18 * 60 })) },
    },
  });
  await setAvatar(jordan.id, "avatar-jordan");
  const resume = await db.listing.create({
    data: {
      providerId: jordan.id, campusId: demo.id, category: "career", title: "Resume review", tagline: "Get noticed", short: "Line-by-line edits plus a call on how to tell your story for internships.",
      includes: "Tracked-change edits\nFollow-up call", provides: "Your resume and a target job posting", pricing: "FIXED", priceCents: 2000, durationMins: 30,
      locations: "remote", policy: "Free cancellation up to 12 hours before.", hue: 260, createdAt: new Date(Date.now() - 30 * DAY),
    },
  });
  const sam = await db.user.create({ data: { ...verifiedStudent("demo-university", "Sam", "sam"), avatarHue: 200 } });
  {
    const start = at(2, 15, demo.timezone);
    const note = "Could you help tailor my resume for a summer internship?";
    await db.booking.create({
      data: {
        listingId: resume.id, customerId: sam.id, providerId: jordan.id, status: "REQUESTED", startsAt: start, endsAt: new Date(start.getTime() + 30 * 60_000),
        location: "remote", note, pricing: "FIXED", priceCents: 2000, messages: { create: { senderId: sam.id, body: note } },
      },
    });
  }

  const book = async (title: string, status: string, start: Date, location: string, note: string, msgs: [string, string, number][] = [], payment?: string) => {
    const l = listing[title];
    const amount = l.cents ? (l.pricing === "HOURLY" ? Math.round((l.cents * l.mins) / 60) : l.cents) : 4000;
    return db.booking.create({
      data: {
        listingId: l.id, customerId: jordan.id, providerId: l.providerId, status, startsAt: start, endsAt: new Date(start.getTime() + l.mins * 60_000),
        location, note, pricing: l.pricing, priceCents: l.cents,
        messages: { create: msgs.map(([who, body, minsAgo]) => ({ senderId: who === "me" ? jordan.id : l.providerId, body, createdAt: new Date(Date.now() - minsAgo * 60_000) })) },
        ...(payment && {
          payment: {
            create: {
              provider: "fake", amountCents: amount, status: payment,
              ...(payment !== "AWAITING_PAYMENT" && { paymentIntentId: `fake_pi_seed_${title.replace(/\W/g, "")}`, heldAt: new Date(Date.now() - 2 * DAY) }),
              ...(payment === "RELEASED" && { transferId: `fake_tr_seed_${title.replace(/\W/g, "")}`, releasedAt: start }),
            },
          },
          ...(payment === "RELEASED" && { metAt: start }),
        }),
      },
    });
  };
  // Upcoming: "You're booked. See you on campus." + the chat from the design.
  await book("Medium knotless braids", "ACCEPTED", at(1, 14, demo.timezone), "provider", "", [
    ["them", "Hey Jordan! I've accepted your request.\nWe're set for 2 PM at my residence hall.\nI'll share the room details before you arrive.", 120],
    ["me", "Perfect, thank you! I'll come with my hair washed and blow-dried.", 118],
    ["them", "Exactly! Send over any inspo when you can.\nSee you soon 💛", 117],
  ], "HELD");
  // Waiting: "Your request is on its way."
  await book("Boho knotless braids", "REQUESTED", at(8, 14, demo.timezone), "provider", "Mid-back length, color 1B please!", [["me", "Mid-back length, color 1B please!", 30]]);
  // Past: "All done. How did it go?" → "Tell Aisha how it went"
  await book("Gel-X manicure", "COMPLETED", at(-2, 15, demo.timezone), "campus", "", [["them", "Thanks Jordan! Enjoy the set 💅", 2 * 24 * 60]], "RELEASED");
  // Started 10 minutes ago and paid: tap "I met Theo" to release the payment.
  await book("Grad photo session", "ACCEPTED", new Date(Date.now() - 10 * 60_000), "campus", "", [["them", "I'm by the main quad fountain!", 12]], "HELD");
  // Accepted but not paid yet: try the (test) checkout.
  await book("Calculus, made clear", "ACCEPTED", at(3, 16, demo.timezone), "remote", "Midterm on derivatives next week", [["them", "Accepted! Pay when you're ready and you're locked in.", 60]], "AWAITING_PAYMENT");
  for (const t of ["Medium knotless braids", "Gel-X manicure", "Grad photo session", "Calculus, made clear"]) {
    await db.savedListing.create({ data: { userId: jordan.id, listingId: listing[t].id } });
  }
  // A provider proposed a new time (accept it or cancel).
  {
    const l = listing["Mock interviews"];
    const start = at(5, 18, demo.timezone);
    await db.booking.create({
      data: {
        listingId: l.id, customerId: jordan.id, providerId: l.providerId, status: "RESCHEDULE_PROPOSED", startsAt: start, endsAt: new Date(start.getTime() + l.mins * 60_000),
        proposedStartsAt: at(7, 19, demo.timezone), location: "remote", note: "Interview for a summer internship!", pricing: l.pricing, priceCents: l.cents,
        messages: { create: [{ senderId: jordan.id, body: "Interview for a summer internship!" }, { senderId: l.providerId, body: "I have a class then. Does a bit later in the week work? Also, can you send the deposit on Venmo first?" }] },
      },
    });
  }

  // Admin + moderation queue examples.
  await db.user.create({ data: { email: "admin@demo.edu", emailVerifiedAt: new Date(), firstName: "Avery", lastInitial: "A", onboardedAt, isAdmin: true, avatarHue: 20 } });
  const jamie = await db.user.create({
    data: { email: "jamie.transfer@gmail.com", emailVerifiedAt: new Date(), firstName: "Jamie", lastInitial: "R", onboardedAt, campusId: demo.id, avatarHue: 120 },
  });
  await db.manualVerificationRequest.create({
    data: { userId: jamie.id, campusId: demo.id, note: "I'm a transfer student starting this spring. My Demo U email activates after orientation on the 20th. Major: Biology, Class of 2028." },
  });
  await db.listing.create({
    data: {
      providerId: prov["leila"], campusId: demo.id, category: "makeup", title: "Henna Designs", short: "Simple to detailed henna for festivals, weddings and parties. Natural henna only.",
      includes: "Design consult\nAftercare tips", pricing: "STARTING_AT", priceCents: 1500, durationMins: 45, locations: "provider,campus", policy: "Free cancellation up to 12 hours before.",
      hue: 25, moderation: "PENDING",
    },
  });
  const venmo = await db.message.findFirstOrThrow({ where: { body: { contains: "Venmo" } } });
  await db.report.create({ data: { reporterId: jordan.id, targetType: "MESSAGE", targetId: venmo.id, reason: "SCAM", details: "Demo report: asked me to pay a deposit by Venmo first (a sample for the admin queue)." } });

  const counts = { campuses: CAMPUSES.length, providers: PROVIDERS.length, listings: LISTINGS.length, reviews: REVIEWS.length, photos: mediaCount };
  console.log("Seeded (development data only):", counts);
  console.log(`\nDemo sign-ins (enter the email at /welcome; in dev the 6-digit code is shown on screen):\n  jordan@demo.edu — the student from the Figma screens (bookings, chat, saved, provider space)\n  maya@demo.edu   — braids provider with a pending request\n  tyler@samplestate.edu — provider at Sample State\n  admin@demo.edu  — admin console at /admin (manual review, reports, listings)\nOr create a new account and verify any @demo.edu / @samplestate.edu / @exampletech.edu address (code shown on screen in dev).\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
