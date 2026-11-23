import Link from "next/link";
import { providerModeAction, setThemeAction, signOutAction } from "@/app/actions/account";
import { setupPayoutsAction } from "@/app/actions/marketplace";
import { SubmitButton } from "@/components/client";
import { RequestDecision } from "@/components/forms/BookingForms";
import { EmailStart } from "@/components/forms/Onboarding";
import { PageTitle } from "@/components/PageTitle";
import { Avatar, Icon, VerifiedBadge } from "@/components/ui";
import { categoryLabel, durationLabel, fmtInZone, LOCATIONS, money, priceLabel, splitList, type LocationKey } from "@/lib/catalog";
import { db } from "@/lib/db";
import { getCurrentUser, isVerifiedStudent } from "@/server/auth/guards";
import { earningsFor } from "@/server/payments/service";
import { cookies } from "next/headers";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hm = (m: number) => {
  const h = Math.floor(m / 60), mm = m % 60;
  return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

function ModeToggle({ on }: { on: boolean }) {
  return (
    <form action={providerModeAction} className={`mode-card ${on ? "on" : ""}`}>
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <Icon name="briefcase" />
      <span><b>Provider mode</b>{!on && <span className="sub">Offer skills. Stay in the same account.</span>}</span>
      <button className="toggle" role="switch" aria-checked={on} aria-label="Provider mode" />
    </form>
  );
}

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ payouts?: string; verified?: string }> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();

  // ---- Guest ----
  if (!user) {
    return (
      <main className="view">
        <PageTitle title="Your corner of campus" sub="Sign in with your school email to save, book and offer services." />
        <div className="panel"><EmailStart next="/profile" /></div>
        <p className="foot-note">Just looking? You can browse Discover and Search without an account.</p>
      </main>
    );
  }

  const verified = isVerifiedStudent(user);
  const campus = user.verifiedCampus ?? user.campus;
  const gear = <Link className="icon-btn" href="/profile/settings" aria-label="Settings"><Icon name="gear" /></Link>;
  const head = (
    <div className="me-head">
      <Avatar p={user} size="lg" />
      <div>
        <h2>{user.firstName} {user.lastInitial && `${user.lastInitial}.`}</h2>
        {verified ? <VerifiedBadge method={user.studentVerificationMethod} /> : <span className="badge warn"><Icon name="lock" />Not verified yet</span>}
        <div className="sub" style={{ fontSize: 14 }}>{[campus?.name, user.year].filter(Boolean).join(" · ")}</div>
      </div>
    </div>
  );
  const verifyNudge = !verified && (
    <Link href="/profile/settings#verify" className="panel soft" style={{ textDecoration: "none", marginBottom: 14 }}>
      <b style={{ color: "var(--ink)" }}><Icon name="lock" /> Verify you&apos;re a student</b>
      <span className="sub">Confirm a school email (or ask for a review) to request and offer services.</span>
    </Link>
  );

  // ---- Provider space ----
  if (user.providerMode) {
    const [listings, windows, requests, earnings] = await Promise.all([
      db.listing.findMany({ where: { providerId: user.id, status: { in: ["ACTIVE", "PAUSED"] } }, orderBy: { createdAt: "desc" } }),
      db.availabilityWindow.findMany({ where: { providerId: user.id }, orderBy: { weekday: "asc" } }),
      db.booking.findMany({
        where: { providerId: user.id, status: "REQUESTED" },
        orderBy: { startsAt: "asc" },
        include: { listing: { select: { title: true, durationMins: true, campus: { select: { timezone: true, shortName: true } } } }, customer: { select: { firstName: true } } },
      }),
      earningsFor(user.id),
    ]);
    const days = [...new Set(windows.map((w) => w.weekday))];
    return (
      <main className="view">
        <PageTitle title="Your provider space" sub="Same campus. A little more possibility." action={gear} />
        {verifyNudge}
        <ModeToggle on />
        <div className="list" style={{ marginTop: 16 }}>
          {requests.map((r) => {
            const f = fmtInZone(r.startsAt, r.listing.campus.timezone);
            return (
              <div key={r.id} className="req-card">
                <div className="row-line">
                  <span className="pill NEW">New request</span>
                  <b className="price" style={{ fontSize: 22 }}>{r.priceCents ? priceLabel(r.pricing, r.priceCents) : "Quote"}</b>
                </div>
                <h3>{r.listing.title}</h3>
                <span className="sub">{r.customer.firstName} · {r.listing.campus.shortName}</span>
                <b style={{ color: "var(--ink)", fontSize: 14 }}>{f.day} · {f.time} · {LOCATIONS[r.location as LocationKey] ?? r.location}</b>
                {r.note && <p style={{ color: "var(--ink)" }}>&ldquo;{r.note}&rdquo;</p>}
                <RequestDecision bookingId={r.id} pricing={r.pricing} priceCents={r.priceCents} durationMins={r.listing.durationMins} payoutsReady={user.payoutsEnabled} />
                <Link className="text-link" href={`/bookings/${r.id}`}>Propose another time or message</Link>
              </div>
            );
          })}
        </div>

        <div className="section-h"><h2>Your listings</h2><Link className="text-link" href="/profile/listings/new">+ Add listing</Link></div>
        <div className="list">
          {listings.map((l) => (
            <Link key={l.id} href={`/profile/listings/${l.id}/edit`} className="listing-line" style={{ textDecoration: "none" }}>
              <Icon name="doc" />
              <span>
                <b>{l.title}</b>
                <span className="sub">{priceLabel(l.pricing, l.priceCents)}{l.pricing === "FIXED" ? " / session" : ""} · {durationLabel(l.durationMins, "")} · {(() => { const ls = splitList(l.locations, ","); const online = ls.includes("remote"); return online && ls.length > 1 ? "In person or online" : online ? "Online" : "In person"; })()}</span>
              </span>
              {l.moderation === "PENDING" ? <span className="pill">In review</span>
                : l.moderation === "REJECTED" ? <span className="pill DECLINED">Needs changes</span>
                : <span className={`pill ${l.status === "ACTIVE" ? "OK" : ""}`}>{l.status === "ACTIVE" ? "Active" : "Paused"}</span>}
            </Link>
          ))}
          {!listings.length && <p className="note">Offer what you&apos;re good at. Your services show only to students at {campus?.name ?? "your school"}.</p>}
        </div>

        <div className="panel" style={{ marginTop: 16 }}>
          <div className="row-line"><b style={{ color: "var(--ink)", display: "flex", gap: 10, alignItems: "center" }}><Icon name="calendar" />Availability</b><Link className="text-link" href="/profile/availability">Edit</Link></div>
          <span className="sub" style={{ fontSize: 14 }}>
            {windows.length ? `${days.map((d) => DAYS[d]).join(" · ")}   ${hm(windows[0].startMinute)}–${hm(windows[0].endMinute)}` : "Set your hours so customers can pick a time."}
          </span>
        </div>

        <div className="panel" id="payouts" style={{ marginTop: 12 }}>
          {sp.payouts === "ready" && <p className="alert ok">Payouts are set up. You can accept requests.</p>}
          {sp.payouts === "pending" && <p className="alert error">Payout setup isn&apos;t finished yet. Continue where you left off.</p>}
          {sp.payouts === "error" && <p className="alert error">We couldn&apos;t start payout setup. Try again in a minute.</p>}
          {user.payoutsEnabled ? (
            <>
              <b style={{ color: "var(--ink)" }}>Payouts on</b>
              <div className="stat-row" style={{ margin: 0, gridTemplateColumns: "1fr 1fr" }}>
                <div><b>{money(earnings.held)}</b><span>held until meetups</span></div>
                <div><b>{money(earnings.released)}</b><span>paid out</span></div>
              </div>
              <span className="sub">Customers pay when you accept. It&apos;s released to you when they tap &ldquo;I met you&rdquo;.</span>
            </>
          ) : (
            <>
              <b style={{ color: "var(--ink)" }}>Get paid through ServEDU</b>
              <span className="sub">Set up payouts before you accept requests. Customers pay up front; you get it once they confirm you met.</span>
              <form action={setupPayoutsAction}><SubmitButton className="btn sm" pendingText="Opening…">{user.payoutAccountId ? "Continue payout setup" : "Set up payouts"}</SubmitButton></form>
            </>
          )}
        </div>
      </main>
    );
  }

  // ---- Your corner of campus ----
  const theme = (await cookies()).get("servedu_theme")?.value;
  const interests = splitList(user.interests, ",");
  return (
    <main className="view">
      <PageTitle title="Your corner of campus" action={gear} />
      {sp.verified && verified && <p className="alert ok" style={{ marginBottom: 12 }}>You&apos;re verified at {user.verifiedCampus.name}.</p>}
      {head}
      {verifyNudge}
      <ModeToggle on={false} />

      <div className="section-h"><h2>Your interests</h2><Link className="text-link" href="/profile/edit">Edit</Link></div>
      <div className="chips" style={{ flexWrap: "wrap" }}>
        {interests.length ? interests.map((k) => <span key={k} className="chip soft">{categoryLabel(k)}</span>) : <span className="sub">None yet</span>}
      </div>

      <div className="set-list" style={{ marginTop: 18 }}>
        <Link className="set-row" href="/bookings"><Icon name="calendar" /><span>My bookings</span><span /><Icon name="next" /></Link>
        <Link className="set-row" href="/profile/settings#verify"><Icon name="mail" /><span>School email</span><span className="v">{verified ? (user.studentVerificationMethod === "MANUAL_REVIEW" ? "Reviewed" : "Verified") : "Not verified"}</span><Icon name="next" /></Link>
        <form action={setThemeAction} className="set-row">
          <Icon name="moon" /><span>Appearance</span>
          <span className="theme-switch">
            <button name="theme" value="light" aria-pressed={theme === "light"}>Light</button>/
            <button name="theme" value="dark" aria-pressed={theme === "dark"}>Dark</button>
            {theme && <>/<button name="theme" value="system" aria-pressed={false}>Auto</button></>}
          </span>
          <span />
        </form>
      </div>

      <div className="panel" style={{ marginTop: 18 }}>
        <h3>Find help. Share your skills.</h3>
        <p className="sub" style={{ fontSize: 14 }}>Your student account works for booking and offering services. You choose when to switch.</p>
      </div>

      {user.isAdmin && <Link className="btn outline block" href="/admin" style={{ marginTop: 14 }}><Icon name="shield" />Admin console</Link>}
      <form action={signOutAction} style={{ marginTop: 18 }}><button className="link danger">Sign out</button></form>
    </main>
  );
}
