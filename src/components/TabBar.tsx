"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./ui";

const TABS = [
  ["/discover", "Discover", "grid"],
  ["/search", "Search", "search"],
  ["/saved", "Saved", "heart"],
  ["/bookings", "Bookings", "calendar"],
  ["/profile", "Profile", "user"],
] as const;

export function TabBar({ pending, saved, needsVerify }: { pending: number; saved: number; needsVerify: boolean }) {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Main">
      {TABS.map(([href, label, icon]) => (
        <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined} prefetch>
          <Icon name={icon} />
          {label}
          {href === "/saved" && saved > 0 && <span className="count">{saved}</span>}
          {href === "/bookings" && pending > 0 && <span className="count">{pending}</span>}
          {href === "/profile" && needsVerify && <span className="count" aria-label="Verification needed">!</span>}
        </Link>
      ))}
    </nav>
  );
}
