import { notFound } from "next/navigation";
import { devPayAction } from "@/app/actions/marketplace";
import { SubmitButton } from "@/components/client";
import { money } from "@/lib/catalog";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/server/auth/guards";
import { fakeCheckouts, paymentsProviderName } from "@/server/payments/provider";

/** Development stand-in for Stripe Checkout. No card, no real money. */
export default async function TestCheckout({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  if (process.env.NODE_ENV === "production" || paymentsProviderName() !== "fake") notFound();
  const { session = "" } = await searchParams;
  const c = fakeCheckouts.get(session);
  const user = await getCurrentUser();
  if (!c?.bookingId || !user) notFound();
  const b = await db.booking.findFirst({ where: { id: c.bookingId, customerId: user.id }, include: { listing: { select: { title: true } }, provider: { select: { firstName: true } } } });
  if (!b) notFound();
  return (
    <main className="app" style={{ paddingBottom: 24 }}>
      <div className="pad" style={{ display: "grid", gap: 14, paddingTop: 32 }}>
        <p className="alert dev">Test checkout (development). No card is charged. In production this is Stripe Checkout.</p>
        <h1 style={{ fontSize: 26 }}>Pay {money(c.amountCents)}</h1>
        <div className="sub">{b.listing.title} with {b.provider.firstName}</div>
        <div className="panel">
          <b>Held until you meet</b>
          <span className="sub">ServEDU keeps the money and sends it to {b.provider.firstName} only after you tap &ldquo;I met {b.provider.firstName}&rdquo;. If the booking is cancelled, you get it back.</span>
        </div>
        <form action={devPayAction}>
          <input type="hidden" name="session" value={session} />
          <SubmitButton className="btn block" pendingText="Paying…">Pay {money(c.amountCents)} (test)</SubmitButton>
        </form>
        <a className="btn ghost block" href={`/bookings/${b.id}?paycancel=1`}>Cancel</a>
      </div>
    </main>
  );
}
