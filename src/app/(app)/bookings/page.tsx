import Link from "next/link";
import { BookingActions, ReviewForm } from "@/components/forms/BookingForms";
import { PageTitle } from "@/components/PageTitle";
import { Icon, Thumb } from "@/components/ui";
import { durationLabel, fmtInZone, LOCATIONS, money, priceLabel, splitList, type LocationKey } from "@/lib/catalog";
import { db } from "@/lib/db";
import { toMediaView } from "@/lib/media";
import { getCurrentUser } from "@/server/auth/guards";
import { bookingsFor } from "@/server/bookings/service";

type Tab = "upcoming" | "waiting" | "past";
const TAB_OF: Record<string, Tab> = { ACCEPTED: "upcoming", REQUESTED: "waiting", RESCHEDULE_PROPOSED: "waiting", COMPLETED: "past", DECLINED: "past", CANCELLED: "past" };

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <main className="view">
        <PageTitle title="Your bookings" sub="Good plans, all in one place." />
        <div className="empty">
          <Icon name="calendar" />
          <h2>Sign in to see bookings</h2>
          <Link className="btn" href="/welcome?next=/bookings">Sign in with school email</Link>
        </div>
      </main>
    );
  }
  const all = await bookingsFor(user);
  const by = (t: Tab) => all.filter((b) => TAB_OF[b.status] === t);
  const asked = (await searchParams).tab as Tab | undefined;
  const tab: Tab = asked && ["upcoming", "waiting", "past"].includes(asked) ? asked : by("upcoming").length ? "upcoming" : by("waiting").length ? "waiting" : "upcoming";
  const list = tab === "past" ? by("past").reverse() : by(tab);
  const extras = new Map((await db.listing.findMany({ where: { id: { in: list.map((b) => b.listingId) } }, select: { id: true, durationMins: true, durationNote: true, provides: true } })).map((l) => [l.id, l]));

  return (
    <main className="view">
      <PageTitle title="Your bookings" sub="Good plans, all in one place." />
      <nav className="seg" style={{ "--n": 3, marginBottom: 16 } as React.CSSProperties} aria-label="Bookings">
        {(["upcoming", "waiting", "past"] as const).map((t) => (
          <Link key={t} href={`/bookings?tab=${t}`} aria-current={tab === t ? "page" : undefined}>
            {t === "upcoming" ? "Upcoming" : t === "waiting" ? "Waiting" : "Past"}{by(t).length ? ` · ${by(t).length}` : ""}
          </Link>
        ))}
      </nav>

      {!list.length && (
        <div className="empty">
          <Icon name="calendar" />
          <h2>{tab === "upcoming" ? "Nothing booked yet" : tab === "waiting" ? "No requests waiting" : "No past bookings"}</h2>
          <p>When you request a service it shows up here, with messages and status.</p>
          <Link className="btn" href="/discover">Find a service</Link>
        </div>
      )}

      <div className="list">
        {list.map((b, idx) => {
          const tz = b.listing.campus.timezone;
          const s = fmtInZone(b.startsAt, tz);
          const asProvider = b.providerId === user.id;
          const other = asProvider ? b.customer : b.provider;
          const x = extras.get(b.listingId);
          const amount = b.payment ? money(b.payment.amountCents) : priceLabel(b.pricing, b.priceCents);
          const awaitingPay = b.status === "ACCEPTED" && b.payment?.status === "AWAITING_PAYMENT";
          const chip =
            b.status === "ACCEPTED" ? (awaitingPay ? ["Pay to lock it in", "WAITING"] : ["Confirmed", "OK"])
            : b.status === "REQUESTED" ? (asProvider ? ["Needs your answer", "NEW"] : [`Waiting for ${other.firstName}`, "WAITING"])
            : b.status === "RESCHEDULE_PROPOSED" ? ["New time proposed", "WAITING"]
            : b.status === "COMPLETED" ? ["Completed", "OK"]
            : [b.status === "DECLINED" ? "Declined" : "Cancelled", b.status];
          const headline =
            b.status === "ACCEPTED" ? (awaitingPay ? (asProvider ? `Waiting for ${other.firstName} to pay.` : "Accepted! Pay to lock it in.") : asProvider ? `You're booked with ${other.firstName}.` : "You're booked. See you on campus.")
            : b.status === "REQUESTED" ? (asProvider ? `${other.firstName} wants to book you.` : "Your request is on its way.")
            : b.status === "RESCHEDULE_PROPOSED" ? (asProvider ? `Waiting for ${other.firstName} to confirm.` : `${other.firstName} proposed a new time.`)
            : b.status === "COMPLETED" ? (asProvider ? "All done." : "All done. How did it go?")
            : b.status === "DECLINED" ? `${other.firstName} couldn't take this one.` : "This booking was cancelled.";
          const step = b.status === "COMPLETED" ? 3 : b.status === "ACCEPTED" ? 2 : 1;
          const done = ["DECLINED", "CANCELLED"].includes(b.status);
          return (
            <div key={b.id} className="list">
              <article className="bk-card">
                <div className="row-line"><span className={`pill ${chip[1]}`}>{chip[0]}</span><b className="price">{amount}</b></div>
                <Link className="svc-card" href={`/listing/${b.listingId}`}>
                  <Thumb media={b.listing.media[0] ? toMediaView(b.listing.media[0]) : null} hue={b.listing.hue} category={b.listing.category} />
                  <div>
                    <b>{b.listing.title}</b>
                    <small>{b.provider.firstName} · {b.provider.studentVerificationMethod === "MANUAL_REVIEW" ? "Student status reviewed" : "School email verified"}</small>
                    <span className="price">{priceLabel(b.pricing, b.priceCents)}{x && ` · ${durationLabel(x.durationMins, x.durationNote)}`}</span>
                  </div>
                </Link>
                {!done && (
                  <div className="progress3" aria-label="Progress">
                    {["Requested", "Accepted", "Completed"].map((t, i) => <div key={t} className={i < step ? "on" : ""}><i />{t}</div>)}
                  </div>
                )}
                <h3>{headline}</h3>
                <div className="meta-rows">
                  <div><Icon name="clock" />{b.status === "REQUESTED" ? "Requested: " : ""}{s.day} · {s.time}{b.status === "RESCHEDULE_PROPOSED" && b.proposedStartsAt ? ` → ${fmtInZone(b.proposedStartsAt, tz).day} · ${fmtInZone(b.proposedStartsAt, tz).time}` : ""}</div>
                  <div><Icon name="pin" />{b.location === "provider" ? `${b.provider.firstName}'s residence hall` : LOCATIONS[b.location as LocationKey] ?? b.location}</div>
                </div>
                {awaitingPay && !asProvider ? (
                  <Link className="btn block" href={`/bookings/${b.id}`}>Pay {amount}</Link>
                ) : b.status === "RESCHEDULE_PROPOSED" && !asProvider ? (
                  <Link className="btn block" href={`/bookings/${b.id}`}>Review the new time</Link>
                ) : b.status === "REQUESTED" && asProvider ? (
                  <Link className="btn block" href={`/bookings/${b.id}`}>Answer {other.firstName}</Link>
                ) : null}
                <Link className="btn outline block" href={`/bookings/${b.id}`}>Chat with {other.firstName}</Link>
              </article>

              {idx === 0 && tab === "upcoming" && !asProvider && (
                <div className="tip-card">
                  <h3>A smooth start</h3>
                  <p className="sub" style={{ fontSize: 14 }}>
                    {x?.provides ? `Bring: ${splitList(x.provides).join(", ")}.` : `Message ${other.firstName} if you have questions before you meet.`} When you meet, tap &ldquo;I met {other.firstName}&rdquo; to release your payment.
                  </p>
                  <Link className="text-link" href={`/listing/${b.listingId}`}>View service details ›</Link>
                </div>
              )}
              {idx === 0 && tab === "waiting" && !asProvider && b.status === "REQUESTED" && (
                <>
                  <div className="tip-card">
                    <h3>A request isn&apos;t a confirmation</h3>
                    <p className="sub" style={{ fontSize: 14 }}>{other.firstName} can accept or decline. You&apos;ll see an update here once they respond. No payment taken.</p>
                    <b style={{ color: "var(--ink)", fontSize: 13 }}>You can withdraw your request any time.</b>
                  </div>
                  <BookingActions bookingId={b.id} actions={["cancel"]} labels={{ cancel: "Withdraw request" }} />
                </>
              )}
              {tab === "past" && b.status === "COMPLETED" && !asProvider && !b.review && <ReviewForm bookingId={b.id} provider={other.firstName} />}
            </div>
          );
        })}
      </div>
      {list.length > 0 && tab !== "past" && <p className="foot-note">Manage a booking: open it to cancel or reschedule.</p>}
    </main>
  );
}
