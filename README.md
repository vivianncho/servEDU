# ServEDU

Discover trusted student services on your campus. Students only see services from verified students at
their own school, and must verify their school email before requesting a service.

```bash
npm install
npm run dev     # first run sets up the local database and demo data
```

Open http://localhost:3000. Browse without an account, or sign in at `/welcome` with an email and the
6-digit code (in development the code is shown on screen). Try `riley@demo.edu` (customer),
`amara@demo.edu` (provider), `admin@demo.edu` (admin console at `/admin`), or any new `@demo.edu`
address to go through onboarding.

Providers can add up to 8 photos and videos per service (carousel on the service page, slideshow in
Discover). Customers pay in the app after a provider accepts; ServEDU holds the money and releases it
to the provider only when the customer taps "I met them" (Stripe Connect; a test checkout in dev).
Includes manual student review, reschedule proposals, reports and blocks, listing moderation,
an audit-logged admin console, real email via Resend, and rate limiting.

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how it's built, where things live, how the rules are enforced
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md): product requirements
- [prototype/index.html](prototype/index.html): the original clickable prototype
