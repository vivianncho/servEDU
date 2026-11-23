"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { bookingTransitionAction, disputeAction, payAction, requestBookingAction, reviewAction, sendMessageAction } from "@/app/actions/marketplace";
import type { FormState } from "@/app/actions/account";
import { fmtInZone, money, priceLabel, priceNote } from "@/lib/catalog";
import type { MediaView } from "@/lib/types";
import { SubmitButton } from "../client";
import { Alert, Icon, Thumb } from "../ui";

const ACTION_LABEL = { accept_time: "Accept new time", decline: "Decline", cancel: "Cancel" } as const;
const ACTION_CLASS = { accept_time: "btn sm", decline: "btn sm danger", cancel: "btn sm danger" } as const;
type ButtonAction = keyof typeof ACTION_LABEL;

/** One button per allowed action. accept (AcceptForm), propose (ProposeTime) and confirm_met (PaymentPanel) have their own UI. */
export function BookingActions({ bookingId, actions, labels }: { bookingId: string; actions: string[]; labels?: Partial<Record<ButtonAction, string>> }) {
  const [state, act] = useActionState<FormState, FormData>(bookingTransitionAction, null);
  const shown = actions.filter((a): a is ButtonAction => a in ACTION_LABEL);
  if (!shown.length) return null;
  return (
    <>
      <div className="btn-row">
        {shown.map((a) => (
          <form key={a} action={act}>
            <input type="hidden" name="bookingId" value={bookingId} />
            <input type="hidden" name="action" value={a} />
            <SubmitButton className={ACTION_CLASS[a]} pendingText="…">{labels?.[a] ?? ACTION_LABEL[a]}</SubmitButton>
          </form>
        ))}
      </div>
      <Alert state={state?.error ? state : null} />
    </>
  );
}

/**
 * Provider accepts and sets the final price. FIXED uses the listed price; the
 * others are editable (STARTING_AT can't go below the listed price, QUOTE must be entered).
 */
export function AcceptForm({ bookingId, pricing, priceCents, durationMins, payoutsReady, customer }: {
  bookingId: string; pricing: string; priceCents: number | null; durationMins: number; payoutsReady: boolean; customer: string;
}) {
  const [state, act] = useActionState<FormState, FormData>(bookingTransitionAction, null);
  if (!payoutsReady) {
    return (
      <div className="note">
        <b>Set up payouts to accept.</b> {customer} pays through ServEDU, so you need somewhere for the money to go.{" "}
        <a className="text-link" href="/api/payments/connect/start">Set up payouts</a>
      </div>
    );
  }
  const suggested = pricing === "HOURLY" ? Math.round(((priceCents ?? 0) * durationMins) / 60) : priceCents;
  return (
    <form action={act} className="form" style={{ gap: 8 }}>
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="action" value="accept" />
      {pricing === "FIXED" ? (
        <span className="sub">{customer} will pay {money(priceCents ?? 0)}.</span>
      ) : (
        <label className="field">
          <span>Final price{pricing === "QUOTE" ? " (your quote)" : ""}</span>
          <input type="number" name="amount" min={pricing === "STARTING_AT" ? (priceCents ?? 100) / 100 : 1} max={5000} step="0.01" required={pricing === "QUOTE"}
            defaultValue={suggested && pricing !== "QUOTE" ? (suggested / 100).toFixed(2) : undefined} placeholder="e.g. 45" />
          <small>{pricing === "STARTING_AT" ? `At least ${money(priceCents ?? 0)}. ` : pricing === "HOURLY" ? `${money(priceCents ?? 0)}/hr × ${durationMins} min. ` : ""}{customer} sees this before paying.</small>
        </label>
      )}
      <Alert state={state?.error ? state : null} />
      <SubmitButton className="btn sm" pendingText="Accepting…">Accept</SubmitButton>
    </form>
  );
}

/** Provider's request card actions: price (if not fixed) + Decline / Accept in one form. */
export function RequestDecision({ bookingId, pricing, priceCents, durationMins, payoutsReady }: {
  bookingId: string; pricing: string; priceCents: number | null; durationMins: number; payoutsReady: boolean;
}) {
  const [state, act] = useActionState<FormState, FormData>(bookingTransitionAction, null);
  const suggested = pricing === "HOURLY" ? Math.round(((priceCents ?? 0) * durationMins) / 60) : priceCents;
  return (
    <form action={act} className="form" style={{ gap: 10 }}>
      <input type="hidden" name="bookingId" value={bookingId} />
      {pricing !== "FIXED" && payoutsReady && (
        <label className="field">
          <span>Final price{pricing === "QUOTE" ? " (your quote)" : ""}</span>
          <input type="number" name="amount" min={1} max={5000} step="0.01" defaultValue={suggested && pricing !== "QUOTE" ? (suggested / 100).toFixed(2) : undefined} placeholder="e.g. 45" />
        </label>
      )}
      <div className="btn-row even">
        <SubmitButton className="btn outline" name="action" value="decline" pendingText="…">Decline</SubmitButton>
        {payoutsReady ? (
          <SubmitButton className="btn" name="action" value="accept" pendingText="Accepting…">Accept</SubmitButton>
        ) : (
          <a className="btn" href="#payouts">Set up payouts</a>
        )}
      </div>
      <Alert state={state} />
      <span className="sub" style={{ fontSize: 12 }}>{payoutsReady ? "Accept to confirm the time and start chatting." : "Set up payouts so you can accept and get paid."}</span>
    </form>
  );
}

type PaymentInfo = { status: string; amountCents: number; feeCents: number; releasedAt: string | null; refundedAt: string | null };

/**
 * Money state for a booking. Customer: pay → "I met {name}" (releases payment).
 * Provider: sees whether it's paid and held. Either: "Something went wrong" → ServEDU review.
 */
export function PaymentPanel({ bookingId, role, payment, other, canConfirm, confirmFrom, bookingStatus }: {
  bookingId: string; role: "customer" | "provider"; payment: PaymentInfo; other: string; canConfirm: boolean; confirmFrom: string; bookingStatus: string;
}) {
  const [payState, pay] = useActionState<FormState, FormData>(payAction, null);
  const [metState, met] = useActionState<FormState, FormData>(bookingTransitionAction, null);
  const [confirming, setConfirming] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const [dState, dispute] = useActionState<FormState, FormData>(disputeAction, null);
  const amt = money(payment.amountCents);
  const s = payment.status;

  const disputeUi = (s === "HELD") && (
    disputing ? (
      <form action={dispute} className="form" style={{ gap: 8 }}>
        <input type="hidden" name="bookingId" value={bookingId} />
        <textarea name="note" rows={3} minLength={10} maxLength={1000} required placeholder={role === "customer" ? `e.g. ${other} didn't show up` : "e.g. They didn't show up, or won't confirm we met"} />
        <span className="sub">The money stays on hold and a ServEDU admin decides whether to refund it or send it to the provider.</span>
        <Alert state={dState} />
        <div className="btn-row">
          <SubmitButton className="btn sm danger" pendingText="Sending…">Ask ServEDU to review</SubmitButton>
          <button type="button" className="btn sm ghost" onClick={() => setDisputing(false)}>Never mind</button>
        </div>
      </form>
    ) : dState?.message ? <Alert state={dState} /> : (
      <button type="button" className="link" onClick={() => setDisputing(true)}>Something went wrong?</button>
    )
  );

  if (s === "AWAITING_PAYMENT") {
    return role === "customer" ? (
      <form action={pay} className="panel pay-panel">
        <input type="hidden" name="bookingId" value={bookingId} />
        <b>Pay {amt} to lock it in</b>
        <span className="sub">ServEDU holds your money. {other} only gets it after you tap &ldquo;I met {other}&rdquo;. Cancel before it starts and you get it all back.</span>
        <Alert state={payState} />
        <SubmitButton className="btn" pendingText="Opening checkout…">Pay {amt}</SubmitButton>
      </form>
    ) : (
      <div className="panel pay-panel"><b>Waiting for {other} to pay {amt}</b><span className="sub">You&apos;ll get an email when it&apos;s paid. Payment is held until they confirm you met.</span></div>
    );
  }
  if (s === "HELD" || s === "RELEASING") {
    if (role === "provider") {
      return (
        <div className="panel pay-panel held">
          <b>Paid · {amt} held by ServEDU</b>
          <span className="sub">It&apos;s sent to your payout account as soon as {other} taps &ldquo;I met you&rdquo; at the meetup.{payment.feeCents > 0 && ` You receive ${money(payment.amountCents - payment.feeCents)} after the ${money(payment.feeCents)} service fee.`}</span>
          {disputeUi}
        </div>
      );
    }
    return (
      <div className="panel pay-panel held">
        <b>Paid · {amt} held safely</b>
        <span className="sub">When you meet {other}, tap the button below. That&apos;s what sends them the money, so only tap it once you&apos;ve actually met.</span>
        {!canConfirm ? (
          <button className="btn" disabled>I met {other} (from {confirmFrom})</button>
        ) : !confirming ? (
          <button type="button" className="btn" onClick={() => setConfirming(true)}>I met {other}</button>
        ) : (
          <form action={met} className="form confirm-met" style={{ gap: 8 }}>
            <input type="hidden" name="bookingId" value={bookingId} />
            <input type="hidden" name="action" value="confirm_met" />
            <b>Release {amt} to {other}?</b>
            <span className="sub">This can&apos;t be undone.</span>
            <Alert state={metState?.error ? metState : null} />
            <div className="btn-row">
              <SubmitButton className="btn sm" pendingText="Releasing…">Yes, we met. Release payment</SubmitButton>
              <button type="button" className="btn sm ghost" onClick={() => setConfirming(false)}>Not yet</button>
            </div>
          </form>
        )}
        {disputeUi}
      </div>
    );
  }
  if (s === "DISPUTED") {
    return (
      <div className="panel pay-panel">
        <b>ServEDU is reviewing this booking</b>
        <span className="sub">{amt} stays on hold until an admin decides. We&apos;ll email you both.</span>
        {role === "customer" && bookingStatus === "ACCEPTED" && canConfirm && (
          <form action={met}>
            <input type="hidden" name="bookingId" value={bookingId} />
            <input type="hidden" name="action" value="confirm_met" />
            <SubmitButton className="btn sm ghost" pendingText="…">It&apos;s sorted, we met. Release payment</SubmitButton>
          </form>
        )}
      </div>
    );
  }
  if (s === "RELEASED") return <div className="panel pay-panel done"><b>{amt} paid to {role === "customer" ? other : "you"}</b><span className="sub">Released {payment.releasedAt ? new Date(payment.releasedAt).toLocaleDateString() : ""} after the meetup was confirmed.</span></div>;
  if (s === "REFUNDED" || s === "REFUNDING") return <div className="panel pay-panel"><b>{amt} refunded{role === "customer" ? " to your card" : ""}</b><span className="sub">{s === "REFUNDING" ? "Processing…" : "Refunds usually show in 5–10 business days."}</span></div>;
  return null;
}

/** Provider picks one of their open slots to propose instead. */
export function ProposeTime({ bookingId, slots, tz, customer }: { bookingId: string; slots: string[]; tz: string; customer: string }) {
  const [state, act] = useActionState<FormState, FormData>(bookingTransitionAction, null);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  if (!open) {
    return <button type="button" className="btn sm ghost" onClick={() => setOpen(true)}><Icon name="clock" />Propose a new time</button>;
  }
  return (
    <form action={act} className="panel">
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="action" value="propose" />
      <input type="hidden" name="startsAt" value={pick ?? ""} />
      <b>Pick a time that works for you</b>
      <span className="sub">{customer} gets an email and can accept it or cancel. Only times inside your availability are shown.</span>
      {slots.length ? (
        <div className="slots" role="group" aria-label="Your open times">
          {slots.map((s) => {
            const f = fmtInZone(s, tz);
            return <button type="button" key={s} className="slot" aria-pressed={pick === s} onClick={() => setPick(s)}>{f.day}<small>{f.time}</small></button>;
          })}
        </div>
      ) : (
        <p className="note">No open times in the next 10 days. Widen your availability in Profile first.</p>
      )}
      <Alert state={state} />
      <div className="btn-row">
        {pick ? <SubmitButton className="btn sm" pendingText="Sending…">Send new time</SubmitButton> : <button className="btn sm" disabled>Send new time</button>}
        <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>Never mind</button>
      </div>
    </form>
  );
}

export function MessageForm({ bookingId, to }: { bookingId: string; to: string }) {
  const [state, act] = useActionState<FormState, FormData>(sendMessageAction, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.message === "sent") ref.current?.reset();
  }, [state]);
  return (
    <>
      <form ref={ref} action={act} className="compose">
        <input type="hidden" name="bookingId" value={bookingId} />
        <label className="sr" htmlFor="m">Message {to}</label>
        <input type="text" id="m" name="body" placeholder={`Message ${to}…`} autoComplete="off" maxLength={1000} required />
        <SubmitButton className="send" pendingText="…"><Icon name="send" /><span className="sr">Send</span></SubmitButton>
      </form>
      <Alert state={state?.error ? state : null} />
    </>
  );
}

export function ReviewForm({ bookingId, provider }: { bookingId: string; provider: string }) {
  const [state, act] = useActionState<FormState, FormData>(reviewAction, null);
  const [rating, setRating] = useState(0);
  if (state?.message) return <div className="tip-card"><h3>Thanks!</h3><p className="sub">{state.message}</p></div>;
  return (
    <form action={act} className="tip-card">
      <h3>Tell {provider} how it went</h3>
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="rating" value={rating} />
      <div className="star-pick" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button type="button" key={n} role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= rating ? "on" : ""} onClick={() => setRating(n)}>
            <Icon name="star" />
          </button>
        ))}
      </div>
      <textarea name="body" rows={2} placeholder="Tap a star, then share what you loved…" maxLength={1000} />
      <Alert state={state} />
      <SubmitButton className="btn outline block" pendingText="Posting…" disabled={!rating}>Post review</SubmitButton>
      <span className="sub" style={{ fontSize: 12 }}>Reviews are only for completed bookings.</span>
    </form>
  );
}

type RequestProps = {
  listingId: string;
  title: string;
  providerName: string;
  verifiedLabel: string;
  category: string;
  pricing: string;
  priceCents: number | null;
  duration: string;
  cover: MediaView | null;
  hue: number;
  slots: string[];
  locations: string[];
  tz: string;
};

const LOCATION_HINT: Record<string, string> = {
  provider: "Exact address shared after acceptance",
  customer: "You'll share your address after acceptance",
  campus: "You'll agree on a public campus spot",
  remote: "Video call link shared after acceptance",
};

export function RequestForm(p: RequestProps) {
  const [state, act] = useActionState<FormState, FormData>(requestBookingAction, null);
  const [pick, setPick] = useState<string | null>(p.slots[0] ?? null);
  const [loc, setLoc] = useState(p.locations[0]);
  const [open, setOpen] = useState<"time" | "loc" | null>(null);
  const picked = pick ? fmtInZone(pick, p.tz) : null;
  const locLabel = (x: string) => (x === "provider" ? `${p.providerName}'s residence hall` : x === "customer" ? "Your place" : x === "remote" ? "Online" : "Agreed campus spot");
  return (
    <form action={act} className="form" style={{ gap: 0 }}>
      <input type="hidden" name="listingId" value={p.listingId} />
      <input type="hidden" name="startsAt" value={pick ?? ""} />
      <input type="hidden" name="location" value={loc} />
      <div className="step-h">01 Your details</div>
      <div className="svc-card">
        <Thumb media={p.cover} hue={p.hue} category={p.category} />
        <div><b>{p.title}</b><small>{p.providerName} · {p.verifiedLabel}</small><span className="price">{priceLabel(p.pricing, p.priceCents)} · {p.duration}</span></div>
      </div>

      <div className="field-label" style={{ margin: "20px 0 8px" }}>Time</div>
      <button type="button" className="pick" aria-expanded={open === "time"} onClick={() => setOpen(open === "time" ? null : "time")}>
        <Icon name="clock" />
        <span>
          <b>{picked ? new Date(pick!).toLocaleDateString("en-US", { timeZone: p.tz, weekday: "long", month: "short", day: "numeric" }) : "Pick a time"}</b>
          <small>{picked ? `${picked.time} · campus local time` : `${p.providerName} has no open times in the next 10 days`}</small>
        </span>
        <Icon name="next" />
      </button>
      {open === "time" && (
        <div className="pick-pane">
          {p.slots.length ? (
            <div className="slots" role="group" aria-label="Available times">
              {p.slots.map((s) => {
                const f = fmtInZone(s, p.tz);
                return <button type="button" key={s} className="slot" aria-pressed={pick === s} onClick={() => { setPick(s); setOpen(null); }}>{f.day}<small>{f.time}</small></button>;
              })}
            </div>
          ) : <p className="note">Save this service and check back.</p>}
        </div>
      )}

      <div className="field-label" style={{ margin: "20px 0 8px" }}>Location</div>
      <button type="button" className="pick" aria-expanded={open === "loc"} onClick={() => p.locations.length > 1 && setOpen(open === "loc" ? null : "loc")}>
        <Icon name="pin" />
        <span><b>{locLabel(loc)}</b><small>{LOCATION_HINT[loc] ?? ""}</small></span>
        {p.locations.length > 1 ? <Icon name="next" /> : <span />}
      </button>
      {open === "loc" ? (
        <div className="pick-pane radio-list">
          {p.locations.map((x) => (
            <label key={x}><input type="radio" checked={loc === x} onChange={() => { setLoc(x); setOpen(null); }} /> {locLabel(x)}</label>
          ))}
        </div>
      ) : p.locations.length > 1 && (
        <p className="sub" style={{ fontSize: 12, marginTop: 8 }}>Other options: {p.locations.filter((x) => x !== loc).map((x) => locLabel(x).toLowerCase()).join(" · ")}</p>
      )}

      <label className="field" style={{ marginTop: 20 }}>
        <span>Anything {p.providerName} should know? (optional)</span>
        <textarea name="note" rows={3} maxLength={500} placeholder={p.category === "hair" ? `Share your preferred hair length, color or a question for ${p.providerName}…` : `Anything ${p.providerName} should know…`} />
      </label>

      <div className="summary">
        <div className="row-line"><span>{p.title}</span><b>{p.pricing === "QUOTE" ? "Quote" : priceLabel(p.pricing === "STARTING_AT" ? "FIXED" : p.pricing, p.priceCents)}</b></div>
        <span className="sub">{p.pricing === "STARTING_AT" ? `Starting price · ${p.providerName} confirms any extras first.` : priceNote(p.pricing)}</span>
        <span className="ok-text">No payment is taken when you send a request. If {p.providerName} accepts, ServEDU holds your payment until you confirm you met.</span>
      </div>

      <div style={{ marginTop: 14 }}><Alert state={state} /></div>
      <div className="foot" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
        {pick ? <SubmitButton className="btn block" pendingText="Sending…">Send request</SubmitButton> : <button className="btn block" disabled>Send request</button>}
        <span className="sub" style={{ fontSize: 12 }}>{p.providerName} must accept before your booking is confirmed.</span>
      </div>
    </form>
  );
}
