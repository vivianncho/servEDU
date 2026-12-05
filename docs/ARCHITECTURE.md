# ServEDU — Architecture

How the app is built and where things live. Product rules are in [REQUIREMENTS.md](REQUIREMENTS.md).

## Run it

```bash
npm install
npm run dev        # first run creates .env, the SQLite DB and demo data automatically
```

Open http://localhost:3000. Sign-in is passwordless: enter an email at `/welcome` and type the 6-digit
code (in development it's shown on screen, no email is sent). Demo accounts:

| Email | What it shows |
|---|---|
| `riley@demo.edu` | Verified customer at Demo University: bookings, saved, reviews |
| `amara@demo.edu` | Verified provider with a pending request to accept/decline |
| `tyler@samplestate.edu` | Provider at a different school (shows school scoping) |
| `admin@demo.edu` | Admin console at `/admin`: a manual review, a report and a listing are waiting |

Riley also has a booking to pay for (Leila, test checkout), a paid booking that started 15 minutes ago
(tap "I met Priya" to release the payment), and a booking where the provider proposed a new time, and several Demo U
services have generated demo photos, so the carousel and the Discover slideshow are visible right away.

To try onboarding from scratch, sign in with a new address at a school domain (for example
`you@demo.edu`). You'll go through the 6 steps: email → code → campus → name & photo → interests →
Browse / Offer / Both.

| Command | |
|---|---|
| `npm test` | Unit + integration tests (uses a throwaway `prisma/test.db`) |
| `npm run typecheck` / `npm run lint` / `npm run build` | |
| `npm run db:reset` | Wipe and reseed the local database (and delete local uploads) |
| `npm run make-admin -- you@school.edu` | Give an account admin access (`--revoke` to remove) |

## Stack

Next.js 15 (App Router, server components, server actions) · React 19 · TypeScript · Prisma 6 ·
SQLite locally (PostgreSQL in production) · Zod · Vitest. No external auth or email vendor is needed in dev.

## Layers

```
src/app/            Routes. Thin: read params, call src/server, render.
  (app)/            Tabbed pages: discover, search, saved, bookings, profile (+ settings, edit,
                    availability, listings/new, listings/[id]/edit)
  welcome/          Sign-in + 6-step onboarding (email, code, campus, you, interests, intent)
  (app)/profile/listings/[id]/edit   Edit a service + manage its photos/videos
  (page)/           Full-screen pages without the tab bar: listing/[id], listing/[id]/request,
                    provider/[id], bookings/[id]
  admin/            Admin console (requireAdmin → 404 for everyone else)
  api/listings/[id]/media   POST upload (route handler: big files + progress)
  media/[...key]    GET uploaded files (Range support for video)
  api/payments/     webhook (Stripe), return (after checkout), connect/start|return (payout onboarding)
  pay/test          Dev-only stand-in for Stripe Checkout (404 in production)
  actions/          Server actions ("use server"): parse FormData → call a service → revalidate/redirect
src/components/     UI. ui.tsx is hook-free (server or client); Reels/Search/forms are client components
src/server/         All business rules. No React. Every rule that matters is enforced here.
  auth/             login.ts (email-code sign-in), onboarding.ts, session (hashed tokens in httpOnly
                    cookie), guards, accounts
  campus/           domains.ts (pure email-domain rules), service.ts (school choice for guests and users)
  verification/     codes.ts (pure code rules), service.ts (send code → confirm → record verification)
  listings/         queries.ts (visibility rule, feed, detail, provider), service.ts (create, edit, pause, save),
                    moderation.ts (LISTING_AUTO_APPROVE)
  bookings/         state.ts (pure state machine), slots.ts (pure availability), service.ts
  media/            sniff.ts (pure file-type + size rules), service.ts (add, reorder, remove)
  storage/          Storage interface + local-disk adapter
  safety/           blocks.ts, reports.ts
  admin/            service.ts: queues and every admin action (each writes ModerationAction)
  payments/         money.ts (pure: agreed price, fee, webhook signature), provider.ts (fake + Stripe
                    adapters), service.ts (payouts, checkout, hold, release, refund, disputes)
  email/            Mailer interface (console, SMTP/Gmail and Resend adapters), notify.ts (best-effort emails)
  rate-limit.ts     Fixed-window limits for sign-in, sign-up, messages, reports, uploads, requests
src/lib/            db client, shared pure helpers (catalog.ts), view-model types
prisma/             schema, migrations, campuses.ts (school + domain config), seed.ts (dev only)
tests/              rules.test.ts (pure), flows.test.ts (against a real DB)
```

Pure modules (`domains.ts`, `codes.ts`, `state.ts`, `slots.ts`, `sniff.ts`, `rate-limit.ts`, `catalog.ts`) have no I/O, so the rules
are tested directly.

## The three core rules

### 0. Sign-in, onboarding, design

- **Passwordless.** `/welcome`: enter an email → a 6-digit code (hashed, bound to the email and to this
  browser by an httpOnly cookie, 15-min expiry, 5 tries, 60-s resend wait, rate-limited per email and per
  IP) → signed in. New accounts are created on first sign-in. A code sent to an approved school domain
  also verifies the student at that school, so most students are verified in step 2. Any other email works
  too: those students browse, and can verify a school email later or ask for a manual review in Settings.
- **Onboarding** (steps 3–6): campus (fixed by the school email when verified), first name + photo,
  interests, and Browse / Offer / Both (sets Provider mode). Signed-in users who haven't finished are sent
  back to it.
- **First screen is sign-in.** New visitors land on `/welcome`; "Try it out first" sets a cookie and
  skips to Discover.
- **Guests browse first.** They pick a school and use Discover/Search freely. After ~10 minutes of active
  browsing a dismissible sign-in sheet appears (X snoozes it for a day). Requesting a service always opens
  it.
- **Design** follows the Figma file: tokens and both themes live at the top of `globals.css`
  (navy `#173e78`, page `#f5f7fb`, dark `#0c1424`), Bricolage Grotesque headings + Inter body. Appearance
  (Light / Dark / Device) is a cookie applied on the server, so there's no flash.
- **School colors.** Each campus has `colorPrimary` + `colorAccent` (edit in `/admin/schools`). The root
  layout themes the whole app with the colors of the school the viewer browses (`lib/theme.ts` derives
  light + dark palettes and adjusts them until text meets WCAG contrast). Picking a school in onboarding
  previews its colors immediately.

### Email and data safety

- **One send path.** `server/email/send.ts` sends every email and records it in `EmailLog` (recipient,
  kind, subject, outcome). Codes never go in subjects, bodies are never stored, rows are deleted after
  180 days. Admins see it at `/admin/emails`.
- **Codes** are HMAC-SHA256(`AUTH_SECRET`, email:code): a copied database can't be brute-forced without
  the secret. `npm run dev` generates `AUTH_SECRET`; production refuses to start sign-ins without one.
- **Sessions** store only a SHA-256 of the cookie token. Cookies are httpOnly, SameSite=Lax, Secure in
  production.
- **Cleanup:** used/expired codes and expired sessions are purged hourly (piggybacking on sign-ins).
- **Privacy:** other students only ever get a provider's first name, initial, photo and verification
  badge (`providerSelect`); emails are visible only to their owner and admins.
- **Headers:** X-Frame-Options DENY, nosniff, strict referrer, restrictive Permissions-Policy, CSP
  `frame-ancestors 'none'`, HSTS in production.
- The console mailer refuses to run in production (it would put codes in server logs).
- **Profile** has two faces: "Your corner of campus" and, with Provider mode on, "Your provider space"
  (requests with Decline/Accept, listings, availability, payouts). Settings (gear) holds school,
  verification, appearance, blocked users and account.

### 1. Verified students only can request (or offer) a service

A user is a **verified student** when `studentVerifiedAt` and `verifiedCampusId` are set
(`isVerifiedStudent` in `server/auth/guards.ts`). That happens in `confirmSchoolEmailCode`, or when an admin
approves a manual review (below). School email verification requires:

1. the user picked a school (`campusId`);
2. they entered an email whose domain **exactly** matches one of that school's `CampusDomain` rows
   (no subdomains, and `.edu` alone is never trusted). An email from another listed school gets
   "switch your school to X";
3. they entered the 6-digit code sent to it: hashed at rest, bound to that email, 15-minute expiry,
   5 attempts, 60-second resend cooldown. One school email can verify only one account.

The gate is enforced on the server in three places, not just in the UI:

- `/listing/[id]/request` calls `requireVerifiedStudent()`, which redirects to
  `/profile?next=…&verify=1`. After verifying, the user is sent back to the request.
- `requestBookingAction` calls `requireVerifiedStudent()` again.
- `requestBooking()` takes a `VerifiedStudent` and re-checks that the listing is at *their verified school*
  and the time is one of the provider's open slots, recomputed on the server.

Creating listings and setting availability require the same verification.

**Manual review** (students without a school email yet, e.g. transfers): the student confirms their
*sign-in* email with a code, then sends their school + a short note (no documents, by design). An admin
approves or rejects in `/admin/verifications`; approval sets `studentVerificationMethod = MANUAL_REVIEW`
and the badge reads "Student status reviewed" instead of "School email verified". Switching school
withdraws a pending request; verifying a school email supersedes it.

### 2. You only see services from your own school

`getBrowsingCampus()` decides which school you're browsing:
verified campus, then the school chosen on your profile, then a `servedu_campus` cookie for guests.
First-time visitors get a school picker.

Every query goes through one visibility rule, `visibleAt(campusId)` in `listings/queries.ts`:
the listing is `ACTIVE` and moderation-`APPROVED`, at that campus, its **provider is an active student
verified at that same campus**, and (for a signed-in viewer) **neither has blocked the other**. Detail, provider and save actions use it too, so a link to another school's listing returns
"Not available".

Switching school clears verification (`chooseCampus`). Verification belongs to one school, so you
re-verify with the new school's email. A provider's listings disappear from their old school
automatically, because the provider is no longer verified there.

### 3. Profile

`/profile`: sign up / sign in → choose school → verify school email → edit profile (name, year, major,
bio, interests). Verified students also get provider tools: incoming requests (accept/decline),
"My services" (create, pause/resume) and weekly availability.

### 4. Photos, videos, carousel and slideshow

- Up to 8 photos/videos per service (`ListingMedia`, ordered by `position`; the first is the cover).
  Photos: JPEG/PNG/WebP/GIF ≤ 10 MB. Videos: MP4/MOV/WebM ≤ 75 MB and ≤ 90 s.
- **Upload path:** the browser downscales photos to 2048px JPEG (fast uploads from phones) and grabs a
  poster frame from each video, then `POST /api/listings/[id]/media` with an XHR so each file shows a
  progress bar. The server re-checks ownership, count and size, and detects the type from the file's
  magic bytes (a renamed SVG/HTML file is rejected). Files are stored under random keys.
- **Serving:** `/media/<key>` streams from Storage with `Range` support (video seeking; Safari needs it),
  immutable caching, `nosniff` and a sandbox CSP.
- **Display:** the service page has a swipeable carousel (scroll-snap, dots, arrows, ←/→, counter; only the
  visible video plays). In Discover, a service with several items plays as a slideshow while it's on
  screen (photos 4 s, videos muted until they end, progress segments on top; tap left/right to step,
  double-tap still saves; no auto-advance with reduced motion). Off-screen reels don't download video.
  Lists, bookings and the provider portfolio use the cover/poster as a thumbnail. No media → generated art.
- **Managing:** the create form queues files and uploads them right after the service is saved; the edit
  page (`/profile/listings/[id]/edit`) uploads immediately and supports reorder, set cover, and delete.

### 5. Bookings: propose a new time

`REQUESTED → RESCHEDULE_PROPOSED → ACCEPTED` (see `bookings/state.ts`). The provider can propose instead of
accepting, or move a confirmed booking before it starts; they pick from their own open slots (validated
on the server). The customer accepts (the booking moves, with a clash check) or cancels. Booking pages
auto-refresh every 10 s while the booking is open, so messages and status changes appear without reloading.

### 6. Payments: held until "I met them"

```
provider accepts (sets final price) → customer pays → HELD by ServEDU
   → customer taps "I met {provider}" (from 30 min before start) → RELEASED to provider, booking COMPLETED
   → cancelled / declined → REFUNDED automatically (or VOID if never paid)
   → "Something went wrong?" (either side) → DISPUTED → admin releases or refunds
```

- **Price:** FIXED uses the listed price; STARTING_AT can go up but not below; HOURLY defaults to rate ×
  length; QUOTE must be entered. The customer sees the amount before paying (`payments/money.ts`).
- **Providers** must set up payouts before accepting (Stripe Connect Express onboarding). Profile →
  Payouts shows money held and paid out.
- **Money flow (Stripe):** "separate charges and transfers". Checkout charges the customer into the
  platform account; nothing goes to the provider until `confirmMet`, which creates a Transfer (minus
  `PLATFORM_FEE_PERCENT`) tied to the charge. Refunds use the PaymentIntent. Every money call uses an
  idempotency key, and the payment row is locked (`RELEASING` / `REFUNDING`) during the call, so a
  double-tap or retry can't pay twice. A payment that arrives for a cancelled or already-paid booking is
  refunded automatically.
- **Payment is recorded** on the return redirect *and* by the webhook (`checkout.session.completed`,
  signature-verified); either one is enough and both are safe to repeat.
- **No auto-release:** money only moves to the provider when the customer confirms (or an admin decides).
  Money still held 3+ days after a booking, failed refunds and disputes appear in `/admin/payments`.
- **Dev:** `PAYMENTS_PROVIDER=fake` uses `/pay/test` (no card, no keys) and instant test payouts. It refuses
  to run in production.

### 7. Trust & safety and the admin console

- **Report** users, listings, messages and reviews (reason + optional details). You can only report what
  you can see; duplicate open reports and floods are rejected.
- **Block** from a provider page or booking: hides each other's services both ways, stops new requests and
  messages, removes their services from your Saved. Unblock from Profile → Blocked.
- **Moderation:** with `LISTING_AUTO_APPROVE=false`, new and edited listings (including new media) wait for
  approval; the provider sees "In review" / the rejection reason. Dev defaults to `true`.
- **Admin console** (`/admin`, admins only, 404 for others): manual verification queue, reports (hide
  listing / hide review / suspend account / resolve / dismiss), listing moderation, user search with
  suspend/reinstate (suspension signs them out everywhere), schools & approved email domains (free-mail
  providers and bare suffixes are refused), and the audit log. **Every admin action is written to
  `ModerationAction`** in the same transaction as the change.
- **Email notifications** (best effort, never block the action): new request, accepted/declined, new time
  proposed/accepted, cancelled, completed, new review, manual review decision, listing approved/hidden.
- **Rate limits** (`server/rate-limit.ts`): sign-in per email and per IP, sign-up per IP, messages,
  reports, uploads, booking requests, manual review requests.

## Data model

See `prisma/schema.prisma`: `Campus`, `CampusDomain`, `User` (holds chosen campus + verification fields),
`Session`, `EmailVerification` (purpose `SCHOOL` or `ACCOUNT`), `ManualVerificationRequest`, `Listing`
(+ `moderation`), `ListingMedia`, `AvailabilityWindow`, `SavedListing`, `Booking` (+ `proposedStartsAt`),
`Message`, `Review`, `Block`, `Report`, `ModerationAction`. Status fields are strings validated in `src/server` (portable between SQLite and Postgres).
Ratings are always computed from visible `Review` rows. A provider with none shows "New provider", never
a default 5.0.

## Why it feels smooth

- Server components render with data in one pass. `loading.tsx` skeletons show instantly on tab changes.
- Hearts are optimistic (`useSave`) and roll back on error.
- The reels feed prefetches the detail page of the current and next service, so swipe-right opens instantly.
- Discover remembers scroll position per school when you come back from a detail page.
- Search filters the campus's listings on the client (`useDeferredValue`), with no round-trip per keystroke.
- Every form shows a pending state (`SubmitButton` + `useFormStatus`).

## Going to production

1. **Database:** in `schema.prisma` set `provider = "postgresql"`, set `DATABASE_URL`, and run
   `prisma migrate dev` to regenerate migrations for Postgres.
2. **Schools:** replace the fictional schools in `prisma/campuses.ts` (or add real ones in
   `/admin/schools`) with your pilot campuses and every student email domain they issue. The demo seed
   refuses to run in production.
3. **Email:** either `EMAIL_PROVIDER=smtp` with `SMTP_USER`/`SMTP_PASS` (e.g. a Gmail address + app
   password, ~500 emails/day) or `EMAIL_PROVIDER=resend` with `RESEND_API_KEY` and `EMAIL_FROM` (a sender
   on a domain you verified in Resend, with SPF/DKIM). Check with `npm run email:test -- you@school.edu`. Codes are only shown on screen with the console mailer outside production.
   Set `AUTH_SECRET` to your own random value (`openssl rand -base64 48`) and keep it secret.
4. **Admins:** sign up, then `npm run make-admin -- you@school.edu`.
5. **Moderation:** set `LISTING_AUTO_APPROVE=false` if admins should approve listings before they show.
6. **Uploads:** the local adapter writes to `UPLOAD_DIR` and works on a single server with a persistent
   disk. For serverless or multiple instances, add an object-store adapter (S3 / R2 / Supabase) in
   `server/storage/index.ts` and set `STORAGE_PROVIDER`. Media URLs are unguessable but not access-controlled.
7. **Payments:** create a Stripe account with Connect enabled (Express). Set `PAYMENTS_PROVIDER=stripe`,
   `STRIPE_SECRET_KEY`, and add a webhook endpoint `https://<your-domain>/api/payments/webhook` for
   `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `account.updated`
   (Connect events too) and set `STRIPE_WEBHOOK_SECRET`. Set `APP_URL` to your public URL. Optional:
   `PLATFORM_FEE_PERCENT`. Stripe's processing fee is paid by the platform. Payout accounts are created
   for the US. Test end to end with Stripe test keys and card 4242 4242 4242 4242 first.
8. **Rate limits** are in-memory (per instance). Move them to Postgres/Redis before running several instances.
9. Not built yet: automatic release if a customer never confirms (deliberately off: an admin decides), partial
   refunds / cancellation-fee enforcement (cancelling refunds in full), tipping, realtime messaging (pages poll every 10 s), automated image
   scanning, HEIC photo support (users are asked to export JPEG), server-side video transcoding.
