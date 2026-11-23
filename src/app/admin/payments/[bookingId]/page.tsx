import { notFound } from "next/navigation";
import { money } from "@/lib/catalog";
import { db } from "@/lib/db";

/** Read-only booking view for resolving a payment (admins only, via the admin layout). */
export default async function AdminBookingPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  const b = await db.booking.findUnique({
    where: { id: bookingId },
    include: {
      listing: { select: { title: true } },
      customer: { select: { id: true, firstName: true, email: true } },
      provider: { select: { id: true, firstName: true, email: true } },
      payment: true,
      messages: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!b) notFound();
  const who = (id: string) => (id === b.customerId ? `${b.customer.firstName} (customer)` : `${b.provider.firstName} (provider)`);
  return (
    <>
      <h1 className="page-h">{b.listing.title}</h1>
      <p className="sub">{b.startsAt.toLocaleString()} · {b.status.toLowerCase()} · {b.payment ? `${money(b.payment.amountCents)} ${b.payment.status.toLowerCase()}` : "no payment"} · met {b.metAt ? b.metAt.toLocaleString() : "not confirmed"}</p>
      <div className="list">
        {b.messages.map((m) => (
          <div key={m.id} className="panel">
            <span className="sub">{who(m.senderId)} · {m.createdAt.toLocaleString()}</span>
            <div>{m.body}</div>
          </div>
        ))}
        {!b.messages.length && <p className="sub">No messages.</p>}
      </div>
    </>
  );
}
