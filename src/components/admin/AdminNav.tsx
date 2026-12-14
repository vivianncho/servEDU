"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({ counts }: { counts: { manual: number; reports: number; listings: number; suspended: number; payments: number } }) {
  const path = usePathname();
  const items: [string, string, number?][] = [
    ["/admin", "Overview"],
    ["/admin/metrics", "Metrics"],
    ["/admin/verifications", "Verification", counts.manual],
    ["/admin/reports", "Reports", counts.reports],
    ["/admin/listings", "Listings", counts.listings],
    ["/admin/payments", "Payments", counts.payments],
    ["/admin/users", "Users"],
    ["/admin/schools", "Schools"],
    ["/admin/emails", "Emails"],
    ["/admin/log", "Audit log"],
  ];
  return (
    <nav className="admin-nav" aria-label="Admin">
      {items.map(([href, label, n]) => (
        <Link key={href} href={href} aria-current={(href === "/admin" ? path === href : path.startsWith(href)) ? "page" : undefined}>
          {label}
          {!!n && <span className="count">{n}</span>}
        </Link>
      ))}
    </nav>
  );
}
