import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/client";
import { SignInToRequest } from "@/components/GuestSignIn";
import { ReportButton } from "@/components/forms/SafetyForms";
import { HeartButton } from "@/components/HeartButton";
import { MediaCarousel } from "@/components/media/MediaCarousel";
import { Avatar, CategoryTag, Icon, Stars, VerifiedBadge } from "@/components/ui";
import { durationLabel, fmtInZone, LOCATIONS, priceLabel, splitList, type LocationKey } from "@/lib/catalog";
import { getCurrentUser, isVerifiedStudent } from "@/server/auth/guards";
import { getBrowsingCampus } from "@/server/campus/service";
import { listingDetail } from "@/server/listings/queries";

export default async function ListingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pending?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  const campus = await getBrowsingCampus(user);
  const d = await listingDetail(id, campus, user);
  if (!d) notFound();
  const { listing: l, card, reviews, slots, isOwn } = d;
  const p = l.provider;
  const tz = l.campus.timezone;
  const verified = isVerifiedStudent(user);
  const requestHref = `/listing/${l.id}/request`;
  const openThisWeek = /today|this week/.test(card.availability);
  const priceKey = l.pricing === "STARTING_AT" ? "Starting at" : l.pricing === "HOURLY" ? "Per hour" : l.pricing === "QUOTE" ? "Price" : "Price";
  const priceVal = l.pricing === "QUOTE" ? "Quote" : priceLabel(l.pricing === "STARTING_AT" ? "FIXED" : l.pricing, l.priceCents);

  return (
    <main className="page slide">
      <div className="sheet-bar">
        <BackButton />
        <span className="bar-title">Service details</span>
        {!isOwn ? <HeartButton id={l.id} title={l.title} initial={card.saved} /> : <span />}
      </div>
      <MediaCarousel media={card.media} hue={l.hue} category={l.category} title={l.title} tag={<CategoryTag category={l.category} />} />

      <div className="detail-body">
        {isOwn && l.moderation !== "APPROVED" && (
          <p className={`alert ${l.moderation === "REJECTED" ? "error" : "ok"}`} role="status">
            {l.moderation === "REJECTED"
              ? <>Hidden by a moderator: {l.moderationNote || "doesn't meet the guidelines"}. Edit it to send it for review again.</>
              : <>{sp.pending ? "Published! " : ""}Waiting for a quick review before students at {l.campus.shortName} can see it. You&apos;ll get an email.</>}
          </p>
        )}
        {isOwn && l.status === "PAUSED" && <p className="alert error">Paused. Resume it from Profile to show it again.</p>}
        {openThisWeek && <span className="avail-pill">Available this week</span>}
        <h1>{l.title}</h1>
        <p className="sub">
          {card.rating ? <>{card.rating.avg.toFixed(1)}★ · {card.rating.count} review{card.rating.count === 1 ? "" : "s"}</> : "New provider"}
          {" · "}{card.completed > 0 ? `${card.completed} completed booking${card.completed === 1 ? "" : "s"}` : "No completed bookings yet"}
        </p>

        <Link className="provider-line" href={`/provider/${p.id}`}>
          <Avatar p={p} />
          <span><b>{p.firstName} {p.lastInitial && `${p.lastInitial}.`}</b><VerifiedBadge method={p.studentVerificationMethod} /></span>
          <Icon name="next" />
        </Link>

        <div className="facts">
          <div className="fact"><div className="k">{priceKey}</div><div className="v">{priceVal}</div></div>
          <div className="fact"><div className="k">Duration</div><div className="v">{durationLabel(l.durationMins, l.durationNote)}</div></div>
        </div>

        <h3 style={{ fontSize: 20 }}>{l.tagline || "About this service"}</h3>
        <p className="prose">{l.short}</p>
        {l.includes && <><div className="block-h">Includes</div><ul className="clean">{splitList(l.includes).map((x) => <li key={x}>{x}</li>)}</ul></>}
        {l.provides && <><div className="block-h">You provide</div><ul className="clean">{splitList(l.provides).map((x) => <li key={x}>{x}</li>)}</ul></>}
        <div className="block-h">Where</div>
        <ul className="clean">{splitList(l.locations, ",").map((x) => <li key={x}>{LOCATIONS[x as LocationKey] ?? x}</li>)}</ul>
        <div className="block-h">Next openings · {l.campus.shortName} time</div>
        {slots.length ? (
          <div className="slots">{slots.map((s) => { const f = fmtInZone(s, tz); return <span key={s.toISOString()} className="slot">{f.day}<small>{f.time}</small></span>; })}</div>
        ) : <p className="sub">No openings in the next 10 days.</p>}
        {l.policy && <><div className="block-h">Cancellation</div><p className="prose">{l.policy}</p></>}
        <p className="note pay-note"><Icon name="lock" /> No charge to request. If {p.firstName} accepts, you pay through ServEDU and we hold it until you confirm you met.</p>

        <div className="block-h">Reviews</div>
        {reviews.length ? reviews.map((r) => (
          <div key={r.id} className="review">
            <div className="meta">
              <Stars n={r.rating} />
              <b style={{ color: "var(--ink)" }}>{r.author.firstName}</b>
              <span>{r.createdAt.toLocaleDateString("en-US", { month: "short", timeZone: tz })} · verified booking</span>
            </div>
            {r.body && <div>{r.body}</div>}
            {user && r.authorId !== user.id && <ReportButton targetType="REVIEW" targetId={r.id} compact label="Report review" />}
          </div>
        )) : <p className="sub">No reviews yet. Reviews appear only after completed bookings.</p>}

        {!isOwn && user && (
          <div className="btn-row" style={{ marginTop: 16 }}>
            <ReportButton targetType="LISTING" targetId={l.id} label="Report this service" />
          </div>
        )}
        {!isOwn && !verified && (
          <div className="note" style={{ marginTop: 16, display: "flex", gap: 8 }}>
            <Icon name="lock" />
            <span>Only verified students at {l.campus.name} can request services. {user ? "Confirm your school email in Settings, it takes a minute." : "Sign in with your school email to request."}</span>
          </div>
        )}
      </div>

      <div className="foot">
        <div className="price-big">
          <b>{l.pricing === "QUOTE" ? "Quote" : priceLabel(l.pricing, l.priceCents)}</b>
          <span>{durationLabel(l.durationMins, l.durationNote)} · no charge yet</span>
        </div>
        {isOwn ? (
          <Link className="btn ghost" href={`/profile/listings/${l.id}/edit`}>Edit listing</Link>
        ) : verified ? (
          <Link className="btn" href={requestHref} prefetch>{l.pricing === "QUOTE" ? "Request a quote" : "Request service"}</Link>
        ) : user ? (
          <Link className="btn" href={`/profile/settings?next=${encodeURIComponent(requestHref)}&verify=1#verify`}><Icon name="lock" />Verify to request</Link>
        ) : (
          <SignInToRequest href={`/welcome?next=${encodeURIComponent(requestHref)}`} next={requestHref}>Request service</SignInToRequest>
        )}
      </div>
    </main>
  );
}
