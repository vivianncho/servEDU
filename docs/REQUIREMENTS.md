# ServEDU — MVP Requirements

> Promise: **Discover trusted student services on your campus.**
> A campus-based, student-to-student services marketplace built around visual, swipe-based discovery,
> school-email verification, provider portfolios, booking requests, messaging and reviews.

This document condenses the product specification into buildable requirements. The source spec was
received truncated after section 11 ("12. Provider listing creation" has a heading only); requirements
for sections 12+ below are inferred from sections 1–11 and flagged **(inferred)**.

---

## 1. Users and roles

- One account per student. Any account can act as **customer**; enabling **provider mode** adds provider tools. No second account.
- `ADMIN` is a separate role flag on a normal account, used for moderation and manual verification.
- Account status: `ACTIVE` or `SUSPENDED` (suspended users cannot sign in or act).

## 2. Functional requirements

### 2.1 Authentication & verification (spec §6)
| ID | Requirement |
|----|-------------|
| A1 | Email + password sign-up and sign-in. Passwords hashed (scrypt). Sessions stored server-side as SHA-256 hashes of random tokens in an httpOnly, SameSite=Lax, Secure (prod) cookie. |
| A2 | Every new account must prove control of its email with a 6-digit one-time code (hashed at rest, 15-min expiry, max 5 attempts, 60-s resend cooldown). |
| A3 | `Campus` + `CampusDomain` tables hold approved domains. **A `.edu` suffix is never trusted on its own**; domain match is exact (no implicit subdomains). |
| A4 | A user is *school-email verified* only when (1) their domain exactly matches an active campus's approved domain, (2) they complete the code, and (3) the result is recorded (`studentVerifiedAt`, `studentVerificationMethod = SCHOOL_EMAIL`, `verifiedDomain`). |
| A5 | Users without an approved school email can verify their email, then submit a **manual review request** (campus + short note). No documents are uploaded or stored. Admins approve/reject; result recorded with `MANUAL_REVIEW`. |
| A6 | UI copy says **"School email verified"** (or "Student status reviewed" for manual approval). Never "Identity verified". |
| A7 | Marketplace features require a verified student with a campus. |

### 2.2 Onboarding (spec §7)
Short, in order: account → verify → confirm campus → first name → profile photo → interests → intent (`BROWSE`, `PROVIDE`, `BOTH`). Provider setup is never required to browse; it can be done later.

### 2.3 Navigation (spec §8)
Mobile-first bottom nav: **Discover · Search · Saved · Bookings · Profile**. Provider mode adds **My Listings · Requests · Availability · Provider Dashboard** (reached from Profile, one app).

### 2.4 Discover / swipe (spec §9)
- One card at a time: main image, title, provider first name + photo, verified badge, campus, starting price/pricing type, rating + count (or "New provider"), category, short description, availability indicator.
- Swipe left = skip, swipe right = **save only** (never books or messages). Tap = detail. Visible Skip/Save buttons and keyboard support (←/→/Enter).
- Transparent feed rules, in order: user's campus → `ACTIVE` + moderation `APPROVED` → not own listing → not blocked either way → not skipped in last 7 days → not saved → not currently booked by the user → sorted: interest-category match first, then providers with availability, then newest. No repeats within a session.

### 2.5 Service detail (spec §10)
Title, provider, verified status, campus, pricing (`FIXED` "$X", `STARTING_AT` "Starting at $X", `HOURLY` "$X/hr", `QUOTE` "Request a quote"), gallery, description, includes, customer-provides, duration range, location options, availability preview, rating/count, completed bookings (when > 0), cancellation policy, Report, Save, **Request Service**. Quote services are never shown as fixed price.

### 2.6 Provider profile (spec §11)
First name, photo, badge, campus, bio, categories, avg rating, review count, completed bookings, response rate/time **only with ≥5 requests**, listings, portfolio, reviews, Report + Block. **No fabricated metrics; no default 5.0** — show "New provider" instead.

### 2.7 Listings (spec §12, inferred)
Provider creates listings: category, title, short + full description, includes, customer provides, pricing type + amount (integer cents), duration min/max, location options, cancellation policy, 1–8 portfolio images. Statuses `DRAFT → ACTIVE ⇄ PAUSED → DEACTIVATED`. New/edited listings enter moderation `PENDING`; only `APPROVED` listings appear in discovery (admins can auto-approve verified providers via config to keep the pilot moving).

### 2.8 Availability (inferred)
Weekly recurring windows (weekday, start, end, campus timezone). Booking requests must fall inside a window and not overlap the provider's accepted bookings.

### 2.9 Bookings (inferred from §3, §5)
State machine:
```
REQUESTED ──accept──▶ ACCEPTED ──complete──▶ COMPLETED ──▶ review
    │  └─propose time─▶ RESCHEDULE_PROPOSED ──customer accepts──▶ ACCEPTED
    ├─decline──▶ DECLINED
    └─cancel (customer, or either party before start)──▶ CANCELLED
```
Price and pricing type are snapshotted at request time. Only the provider can accept/decline/complete; only participants can view. Completion allowed only after the start time.

### 2.10 Messaging (inferred)
One conversation per booking (created with the request), between the two participants only. Text only, length-limited, rate-limited; blocked users cannot message. Polling refresh in MVP (realtime later). Messages can be reported.

### 2.11 Reviews (inferred)
One review per `COMPLETED` booking, by the customer only, rating 1–5 + optional text. Ratings are computed from visible reviews only. Admins can hide reviews.

### 2.12 Trust & safety (inferred)
Report users, listings, messages, reviews (reason + details). Block users (hides each other's listings, prevents booking/messages). Admin console: manual verification queue, report queue, listing moderation, hide review, suspend user. Every admin action written to `ModerationAction` audit log.

### 2.13 Payments
**Out of MVP core.** Bookings work without payments; price is agreed in-app and paid off-platform. If added later: Stripe Connect (Express) only, after bookings are stable.

## 3. Non-functional requirements
- Mobile-first, responsive, WCAG 2.1 AA intent (labels, focus states, contrast, keyboard swipe alternatives).
- All business logic in `src/server/**`, never in UI components. Server-side validation (Zod) on every mutation.
- Ownership/participant checks on every read/write of bookings, messages, listings.
- Money as integer cents. Timestamps UTC; display in campus timezone.
- No secrets in source; `.env*` git-ignored. No fake reviews, ratings, user counts or testimonials anywhere, including the landing page.
- Seed/demo data only in development, clearly labeled.

## 4. Assumptions
1. **Pilot campus is not yet chosen.** Dev seed uses a clearly fake "Demo University" (`demo.edu`). Real campuses + domains are added through the seed config or admin before launch.
2. Email/password with email-code verification (no magic links) — works on any email provider and keeps one flow.
3. Self-hosted session auth (no third-party auth vendor) keeps the stack to Next.js + Postgres and runs anywhere (Replit, Vercel, Fly). It follows the Lucia/OWASP session pattern.
4. Email delivery uses a `Mailer` interface; dev logs codes to the server console. Production will use Resend (credential requested only at that phase).
5. Image uploads: dev stores to local disk under a `Storage` interface; production uses an object store (S3-compatible / Supabase Storage / Vercel Blob) — chosen at that phase.
6. One timezone per campus.
7. Users must be 18+ (terms checkbox); minors are out of scope.
8. Messaging uses polling, not websockets, in the MVP.

## 5. Architecture

**Stack:** Next.js 15 (App Router, server actions) · React 19 · TypeScript · Tailwind 4 · PostgreSQL 16 · Prisma 6 · Zod · Vitest.

```
servEDU/
├─ prisma/
│  ├─ schema.prisma        # full MVP data model
│  ├─ migrations/          # SQL migrations (committed)
│  └─ seed.ts              # categories + dev-only demo campus
├─ src/
│  ├─ app/                 # routes & UI only (thin)
│  │  ├─ (auth)/           # signup, login, verify
│  │  ├─ onboarding/       # campus, profile, interests, intent
│  │  ├─ (app)/            # discover, search, saved, bookings, profile, provider/*
│  │  └─ admin/            # moderation console
│  ├─ components/          # presentational components
│  ├─ server/              # business logic (no React)
│  │  ├─ auth/             # password, session, verification
│  │  ├─ campus/  listings/  feed/  bookings/  messaging/  reviews/  moderation/
│  │  ├─ email/            # Mailer interface + console / Resend adapters
│  │  └─ storage/          # image Storage interface
│  └─ lib/                 # db client, env, rate-limit, small utils
├─ scripts/                # CLI ops (make-admin, add-campus)
├─ tests/                  # vitest unit + DB integration tests
└─ docs/
```

Key decisions:
- **Server actions + server components** for all mutations/reads; no public JSON API needed in MVP.
- **Route guards** via `requireUser()` / `requireVerifiedStudent()` / `requireAdmin()` in server code (Prisma can't run in edge middleware).
- **Feed** is a deterministic SQL query implementing the rules in §2.4 — explainable, testable.

## 6. Data model (summary — see `prisma/schema.prisma`)
`Campus`, `CampusDomain`, `User`, `Session`, `EmailVerification`, `ManualVerificationRequest`, `Category`, `UserInterest`, `ProviderProfile`, `Listing`, `ListingImage`, `AvailabilityWindow`, `Swipe`, `SavedListing`, `Booking`, `Conversation`, `Message`, `Review`, `Report`, `Block`, `ModerationAction`.

## 7. Risks
| Risk | Mitigation |
|------|------------|
| Safety of in-person services between strangers | School-email verification, reports/blocks, admin suspension, safety guidance copy, campus-location option, no home addresses shown publicly. |
| Verification overclaiming | Exact copy rules (A6); manual review never stores documents. |
| Liability/regulation (e.g. cosmetology licensing, food safety, campus policies on commercial activity) | Terms + category-level notices; check pilot campus policy before launch. **Needs non-engineering review.** |
| Image moderation | Listings moderated before visibility; report flow; later: automated image scanning. |
| Email deliverability to `.edu` domains | Use a reputable provider with SPF/DKIM; resend cooldown; manual review fallback. |
| Payments off-platform → disputes | Clear "pay provider directly" copy in MVP; Stripe Connect later. |
| Single-instance in-memory rate limiter | Acceptable for pilot; move to Postgres/Redis-backed limiter before scaling horizontally. |

## 8. Environment variables (values not needed yet)
| Name | Phase | Purpose |
|------|-------|---------|
| `DATABASE_URL` | 1 | PostgreSQL connection |
| `APP_URL` | 1 | Absolute base URL (emails, cookies) |
| `EMAIL_PROVIDER` | 1 | `console` (dev) or `resend` |
| `RESEND_API_KEY`, `EMAIL_FROM` | 9 | Transactional email |
| `STORAGE_PROVIDER` + bucket credentials | 4 / 9 | Portfolio images |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | post-MVP | Stripe Connect |

## 9. Definition of Done (MVP)
- [ ] A stranger can sign up with an approved school email, verify it, confirm campus and onboard in < 2 minutes.
- [ ] A non-school-email user can request manual review; an admin can approve/reject; the decision is recorded.
- [ ] A provider can enable provider mode, create a listing with images, pricing, duration, locations and availability, and publish it.
- [ ] A customer sees that listing in Discover (same campus only), can skip/save by swipe **and** buttons, and it does not repeat in the session.
- [ ] Search by text + category + price + pricing type works; Saved list works.
- [ ] Customer requests a time inside availability; provider accepts / declines / proposes a new time; both can message.
- [ ] Provider marks complete; customer leaves exactly one review; ratings update; no fabricated metrics anywhere.
- [ ] Users can report and block; admins can moderate listings, reviews, reports, users; actions are audit-logged.
- [ ] Authorization tests prove non-participants cannot read/modify bookings, messages or listings.
- [ ] Typecheck, lint, unit + integration tests pass; production build succeeds; no secrets in repo.
- [ ] Mobile layout usable at 360 px; keyboard-accessible swipe controls.

## 10. Implementation plan (dependency order)
| Phase | Scope | Exit criteria |
|-------|-------|---------------|
| **0** | Requirements, assumptions, architecture, schema, plan | This document + `PROJECT_STATUS.md` |
| **1** | Project scaffold, full schema + migration, campus/domain seed, sign-up/sign-in/sign-out, email-code verification, campus confirm, manual-review request + admin approve/reject | Tests for domain matching, codes, sessions pass; flow works end-to-end locally |
| **2** | Onboarding (name, photo, interests, intent), app shell + bottom nav, profile page | New user reaches Discover shell with interests saved |
| **3** | Provider mode, provider profile, listing CRUD, image upload (local storage adapter), availability windows, listing moderation | Provider publishes approved listing |
| **4** | Discover feed (rules + swipe UI + buttons), service detail, provider profile, Saved | Feed rules covered by tests |
| **5** | Search & filters | Every visible filter works |
| **6** | Booking requests + state machine + provider Requests screen | State-machine & authorization tests |
| **7** | Messaging per booking | Participant-only access tests |
| **8** | Completion + reviews + computed ratings/metrics | No-fabrication tests |
| **9** | Reports, blocks, admin console, audit log; production email + storage adapters | Admin can resolve every report type |
| **10** | Security/accessibility pass, deploy pilot campus | DoD checklist complete |
| later | Stripe Connect, realtime messaging, notifications, multi-campus expansion | — |
