import { notFound } from "next/navigation";
import { AutoRefresh, BackButton } from "@/components/client";
import { AcceptForm, BookingActions, MessageForm, PaymentPanel, ProposeTime, ReviewForm } from "@/components/forms/BookingForms";
import { BlockButton, ReportButton } from "@/components/forms/SafetyForms";
import Link from "next/link";
import { Avatar, Icon, Stars, Thumb, VerifiedBadge } from "@/components/ui";
import { toMediaView } from "@/lib/media";
import { BOOKING_STATUS_TEXT, durationLabel, fmtInZone, LOCATIONS, money, priceLabel, type LocationKey } from "@/lib/catalog";
import { requireUser } from "@/server/auth/guards";
import { bookingForParticipant } from "@/server/bookings/service";
import { allowedActions, canConfirmMet, MET_WINDOW_MS } from "@/server/bookings/state";
import { slotsForListing } from "@/server/listings/queries";
import { hasBlocked, isBlockedEitherWay } from "@/server/safety/blocks";

export default async function BookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string; paid?: string; paycancel?: string }> }) {
  const { id } = await params;
  const { sent, paid, paycancel } = await searchParams;
  const user = await requireUser(`/bookings/${id}`);
  const b = await bookingForParticipant(user, id);
  if (!b) notFound(); // non-participants get a 404, not a hint that it exists

  const role = b.providerId === user.id ? "provider" : "customer";
  const other = role === "provider" ? b.customer : b.provider;
  const tz = b.listing.campus.timezone;
  const f = fmtInZone(b.startsAt, tz);
  const proposed = b.proposedStartsAt ? fmtInZone(b.proposedStartsAt, tz) : null;
  const pay = b.payment;
  const steps = ["Requested", "Accepted", "Paid", "Met", "Reviewed"];
  const paidish = !!pay && ["HELD", "RELEASING", "DISPUTED", "RELEASED"].includes(pay.status);
  const reached = b.status === "COMPLETED" ? (b.review ? 5 : 4) : b.status === "ACCEPTED" ? (paidish ? 3 : 2) : 1;
  const confirmFrom = fmtInZone(new Date(b.startsAt.getTime() - MET_WINDOW_MS), tz).time;
  const actions = allowedActions(b.status, role, b.startsAt);
  const [blockedEither, iBlocked] = await Promise.all([isBlockedEitherWay(user.id, other.id), hasBlocked(user, other.id)]);
  const canPropose = actions.includes("propose");
  const proposeSlots = canPropose ? (await slotsForListing(b.listing, tz, 16)).filter((s) => s.getTime() !== b.startsAt.getTime()) : [];
  const live = ["REQUESTED", "RESCHEDULE_PROPOSED", "ACCEPTED"].includes(b.status) || pay?.status === "RELEASING" || pay?.status === "REFUNDING";

  return (
    <main className="page rise" style={{ paddingBottom: 0 }}>
      {live && <AutoRefresh />}
      <header className="chat-head">
        <BackButton fallback="/bookings" />
        <Avatar p={other} />
        <span>
          <b>{other.firstName} {other.lastInitial && `${other.lastInitial}.`}</b>
          <VerifiedBadge method={other.studentVerificationMethod} />
        </span>
        <details className="menu">
          <summary className="icon-btn" aria-label="More"><Icon name="dots" /></summary>
          <div className="menu-pop">
            <ReportButton targetType="USER" targetId={other.id} label={`Report ${other.firstName}`} />
            <BlockButton userId={other.id} name={other.firstName} blocked={iBlocked} />
          </div>
        </details>
      </header>
      <div className="pad list">
        {sent && <p className="alert ok" role="status">Request sent to {b.provider.firstName}. Nothing is charged until they accept. You&apos;ll see their answer here and by email.</p>}
        {paid && pay?.status === "HELD" && <p className="alert ok" role="status">Paid. ServEDU is holding {money(pay.amountCents)} until you meet {b.provider.firstName}.</p>}
        {paid && pay?.status === "AWAITING_PAYMENT" && <p className="alert ok" role="status">Confirming your payment… this page updates in a few seconds.</p>}
        {paycancel && pay?.status === "AWAITING_PAYMENT" && <p className="alert error" role="status">Payment not completed. You can try again below.</p>}
        <Link className="svc-card" href={`/listing/${b.listingId}`}>
          <Thumb media={b.listing.media[0] ? toMediaView(b.listing.media[0]) : null} hue={b.listing.hue} category={b.listing.category} />
          <div>
            <b>{b.listing.title}</b>
            <small>{b.provider.firstName} · {b.provider.studentVerificationMethod === "MANUAL_REVIEW" ? "Student status reviewed" : "School email verified"}</small>
            <span className="price">{pay ? money(pay.amountCents) : priceLabel(b.pricing, b.priceCents)} · {durationLabel(b.listing.durationMins, b.listing.durationNote)}</span>
          </div>
        </Link>
        <div className="row-line">
          <span className={`pill ${b.status}`}>{BOOKING_STATUS_TEXT[b.status]}</span>
          <span className="sub">{f.day} · {f.time} · {b.location === "provider" ? `${b.provider.firstName}'s residence hall` : LOCATIONS[b.location as LocationKey] ?? b.location}</span>
        </div>
        <div className="timeline" aria-label="Booking progress">
          {steps.map((s, i) => <div key={s} className={i < reached ? "on" : ""}><i />{s}</div>)}
        </div>

        {b.status === "REQUESTED" && (
          <div className="panel">
            <b>{role === "provider" ? `${b.customer.firstName} wants to book you` : `Waiting for ${b.provider.firstName} to respond`}</b>
            {role === "provider" && <span className="sub">Can&apos;t make {f.day}, {f.time}? Propose another time instead of declining.</span>}
            {actions.includes("accept") && (
              <AcceptForm bookingId={b.id} pricing={b.pricing} priceCents={b.priceCents} durationMins={b.listing.durationMins} payoutsReady={user.payoutsEnabled} customer={b.customer.firstName} />
            )}
            <BookingActions bookingId={b.id} actions={actions} />
            {canPropose && <ProposeTime bookingId={b.id} slots={proposeSlots.map((s) => s.toISOString())} tz={tz} customer={b.customer.firstName} />}
          </div>
        )}
        {b.status === "RESCHEDULE_PROPOSED" && proposed && (
          <div className="panel resched">
            <b>{role === "customer" ? `${b.provider.firstName} proposed a new time` : `Waiting for ${b.customer.firstName} to confirm the new time`}</b>
            <div className="time-swap">
              <span><small>Was</small><s>{f.day}, {f.time}</s></span>
              <span><small>New</small><b>{proposed.day}, {proposed.time}</b></span>
            </div>
            <BookingActions bookingId={b.id} actions={actions} labels={{ cancel: "Doesn't work, cancel", decline: "Withdraw & decline" }} />
            {canPropose && <ProposeTime bookingId={b.id} slots={proposeSlots.map((s) => s.toISOString())} tz={tz} customer={b.customer.firstName} />}
          </div>
        )}
        {b.status === "ACCEPTED" && (
          <div className="panel">
            <b>{role === "provider" ? "Confirmed" : "You're booked"}</b>
            {b.listing.policy && <div className="sub">{b.listing.policy}</div>}
            <BookingActions bookingId={b.id} actions={actions} labels={pay?.status === "HELD" ? { cancel: "Cancel & refund" } : undefined} />
            {canPropose && <ProposeTime bookingId={b.id} slots={proposeSlots.map((s) => s.toISOString())} tz={tz} customer={b.customer.firstName} />}
          </div>
        )}
        {pay && (
          <PaymentPanel
            bookingId={b.id}
            role={role}
            other={other.firstName}
            bookingStatus={b.status}
            canConfirm={canConfirmMet(b.startsAt)}
            confirmFrom={confirmFrom}
            payment={{ status: pay.status, amountCents: pay.amountCents, feeCents: pay.feeCents, releasedAt: pay.releasedAt?.toISOString() ?? null, refundedAt: pay.refundedAt?.toISOString() ?? null }}
          />
        )}
        {b.status === "COMPLETED" && role === "customer" && !b.review && <ReviewForm bookingId={b.id} provider={b.provider.firstName} />}
        {b.review && (
          <div className="panel">
            <b>{role === "customer" ? "Your review" : `${b.customer.firstName}'s review`}</b>
            <Stars n={b.review.rating} />
            <div>{b.review.body || "No comment"}</div>
            {b.review.hidden && <span className="sub">Hidden by a moderator.</span>}
          </div>
        )}

        <div className="thread" aria-label="Messages">
          {b.messages.length ? (
            b.messages.map((m, i) => {
              const day = m.createdAt.toLocaleDateString("en-US", { timeZone: tz, weekday: "long", month: "short", day: "numeric" });
              const prev = i ? b.messages[i - 1].createdAt.toLocaleDateString("en-US", { timeZone: tz, weekday: "long", month: "short", day: "numeric" }) : null;
              const mine = m.senderId === user.id;
              return (
                <div key={m.id} className="list" style={{ gap: 6 }}>
                  {day !== prev && <div className="day-sep">{day}</div>}
                  <div className={`msg-wrap ${mine ? "me" : "them"}`}>
                    <div className={`msg ${mine ? "me" : "them"}`}>
                      {m.body}
                      <small>{mine ? "" : `${other.firstName} · `}{m.createdAt.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" })}</small>
                    </div>
                    {!mine && <ReportButton targetType="MESSAGE" targetId={m.id} compact label="Report" />}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="msg sys">Messages stay between you and {other.firstName}.</div>
          )}
          <p className="msg sys">Keep planning and payments in ServEDU. Never pay by Venmo or cash on request.</p>
        </div>
        <div className="composer-bar">
          {blockedEither ? (
            <p className="note">Messaging is off because one of you blocked the other.</p>
          ) : ["REQUESTED", "RESCHEDULE_PROPOSED", "ACCEPTED", "COMPLETED"].includes(b.status) ? (
            <MessageForm bookingId={b.id} to={other.firstName} />
          ) : null}
        </div>
      </div>
    </main>
  );
}
