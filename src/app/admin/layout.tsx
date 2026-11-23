import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav } from "@/components/admin/AdminNav";
import { requireAdmin } from "@/server/auth/guards";
import { adminCounts } from "@/server/admin/service";

export const metadata: Metadata = { title: "Admin · ServEDU", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const c = await adminCounts();
  return (
    <div className="admin">
      <header className="admin-top">
        <Link href="/admin" className="logo">ServEDU <small>admin</small></Link>
        <span className="sub">{admin.firstName} · <Link href="/profile">Back to app</Link></span>
      </header>
      <AdminNav counts={c} />
      <main>{children}</main>
    </div>
  );
}
