import Link from "next/link";
import { adminCounts, auditLog } from "@/server/admin/service";

export default async function AdminHome() {
  const [c, log] = await Promise.all([adminCounts(), auditLog()]);
  const cards: [string, number, string, string][] = [
    ["/admin/verifications", c.manual, "manual reviews waiting", "Students without a school email"],
    ["/admin/reports", c.reports, "open reports", "Users, listings, messages, reviews"],
    ["/admin/listings", c.listings, "listings to review", "New and edited services"],
    ["/admin/payments", c.payments, "payment disputes", "Held money that needs a decision"],
    ["/admin/users", c.suspended, "suspended accounts", "Search, suspend, reinstate"],
  ];
  return (
    <>
      <h1 className="page-h">Overview</h1>
      <div className="admin-cards">
        {cards.map(([href, n, label, sub]) => (
          <Link key={href} href={href} className={`panel admin-card ${n ? "hot" : ""}`}>
            <b>{n}</b>
            <span>{label}</span>
            <small className="sub">{sub}</small>
          </Link>
        ))}
      </div>
      <div className="section-h"><h2>Recent actions</h2><Link className="text-link" href="/admin/log">All</Link></div>
      {log.length ? (
        <table className="admin-table">
          <tbody>
            {log.slice(0, 8).map((a) => (
              <tr key={a.id}><td>{a.createdAt.toLocaleString()}</td><td>{a.admin.firstName}</td><td><code>{a.action}</code></td><td>{a.note}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p className="sub">Nothing yet. Every admin action is recorded here.</p>}
    </>
  );
}
