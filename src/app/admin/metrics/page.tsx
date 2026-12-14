import { marketplaceMetrics } from "@/server/admin/service";

const show = (v: number | null, suffix = "%") => (v == null ? "n/a" : `${v}${suffix}`);

export default async function MetricsPage() {
  const m = await marketplaceMetrics();
  const tiles: [string, string, string][] = [
    [String(m.supply.listingsLive), "live listings", `${m.supply.providers} providers, ${show(m.supply.providerPct)} of verified students`],
    [String(m.bookings.total), "booking requests", `${show(m.bookings.acceptPct)} accepted, ${show(m.bookings.completePct)} completed`],
    [show(m.repeat.repeatPct), "repeat customers", `${m.repeat.repeatCustomers} of ${m.repeat.customers} booked twice or more`],
    [m.reviews.avg == null ? "n/a" : `${m.reviews.avg}/5`, "average rating", `${m.reviews.count} reviews, ${show(m.reviews.reviewPct)} of completed bookings`],
    [`$${(m.money.releasedCents / 100).toFixed(2)}`, "paid to providers", `${m.money.paidBookings} paid bookings`],
  ];
  return (
    <>
      <h1 className="page-h">Metrics</h1>
      <div className="section-h"><h2>Funnel</h2></div>
      <table className="admin-table">
        <tbody>
          {m.funnel.map((f) => (
            <tr key={f.step}><td>{f.step}</td><td><b>{f.n}</b></td><td>{show(f.pct)}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="section-h"><h2>Marketplace</h2></div>
      <div className="admin-cards">
        {tiles.map(([n, label, sub]) => (
          <div key={label} className="panel admin-card"><b>{n}</b><span>{label}</span><small className="sub">{sub}</small></div>
        ))}
      </div>
    </>
  );
}
