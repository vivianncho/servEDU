"use client";

import Link from "next/link";
import type { Toast as T } from "./useSave";

export function Toast({ toast }: { toast: T }) {
  return (
    <div aria-live="polite">
      {toast && (
        <div className="toast">
          {toast.msg}
          {toast.href && <Link href={toast.href} style={{ color: "var(--sun)", fontWeight: 700, textDecoration: "none" }}>{toast.action}</Link>}
        </div>
      )}
    </div>
  );
}
