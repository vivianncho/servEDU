import Link from "next/link";
import { paymentDecisionAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/client";
import { BOOKING_STATUS_TEXT, money } from "@/lib/catalog";
import { paymentsNeedingAttention } from "@/server/payments/service";

const why = (p: Awaited<ReturnType<typeof paymentsNeedingAttention>>[number]) =>
  p.status === "DISPUTED" ? "Dispute"
  : p.status === "RELEASING" || p.status === "REFUNDING" ? "Stuck mid-transfer (check the payments dashboard)"
  : ["CANCELLED", "DECLINED"].includes(p.booking.status) ? "Refund failed on a cancelled booking"
  : "Held 3+ days after the booking. The customer hasn't confirmed they met";

export default async function PaymentsAdminPage() {
  const items = await paymentsNeedingAttention();
  return (
    <>
      <h1 className="page-h">Payments</h1>
      <p className="sub">
        Customers pay when a booking is accepted; ServEDU holds the money and releases it to the provider only when the customer taps
        &ldquo;I met them&rdquo;. Cancelled bookings are refunded automatically. Payments that need a person show up here. Read the booking
        chat before deciding. Every decision is in the audit log.
      </p>
      {!items.length && <div className="empty"><h2>Nothing needs attention</h2></div>}
      <div className="list">
        {items.map((p) => (
          <div key={p.id} className="panel">
            <div className="row-line">
              <b>{money(p.amountCents)} · {p.booking.listing.title}</b>
              <span className={`pill ${p.status === "DISPUTED" ? "DECLINED" : "REQUESTED"}`}>{why(p)}</span>
            </div>
            <div className="sub">
              Customer {p.booking.customer.firstName} ({p.booking.customer.email}) → provider {p.booking.provider.firstName} ({p.booking.provider.email})
              {!p.booking.provider.payoutsEnabled && " · provider payouts not set up"}
            </div>
            <div className="sub">
              Booking {BOOKING_STATUS_TEXT[p.booking.status]?.toLowerCase()} · {p.booking.startsAt.toLocaleString()} · paid {p.heldAt?.toLocaleDateString() ?? "?"} · {p.provider} {p.paymentIntentId}
            </div>
            {p.disputeNote && (
              <blockquote className="quote">
                {p.disputeNote}
                <br /><small>— {p.disputedById === p.booking.customerId ? "customer" : "provider"}</small>
              </blockquote>
            )}
            <Link className="text-link" href={`/admin/payments/${p.bookingId}`}>Read the booking chat</Link>
            {["HELD", "DISPUTED"].includes(p.status) && (
              <ActionForm action={paymentDecisionAction} className="form admin-decide">
                <input type="hidden" name="paymentId" value={p.id} />
                <input type="text" name="note" placeholder="Decision note (required, for the audit log)" maxLength={300} />
                <div className="btn-row">
                  {!["CANCELLED", "DECLINED"].includes(p.booking.status) && (
                    <SubmitButton className="btn sm" name="decision" value="RELEASE" pendingText="…">Release to provider</SubmitButton>
                  )}
                  <SubmitButton className="btn sm danger" name="decision" value="REFUND" pendingText="…">Refund customer</SubmitButton>
                </div>
              </ActionForm>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
