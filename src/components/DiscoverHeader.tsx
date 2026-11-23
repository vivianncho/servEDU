import Link from "next/link";
import { Icon } from "./ui";

/** Dark Discover header: logo, school pill, tagline, For you / Following, search. */
export function DiscoverHeader({ campusName, tab }: { campusName: string; tab: "for-you" | "following" }) {
  return (
    <header className="hero-head">
      <div className="hero-row">
        <div className="logo">ServEDU</div>
        <Link className="school-pill" href="/profile/settings#school" aria-label={`School: ${campusName}. Change school`}>
          {campusName} <Icon name="chevdown" />
        </Link>
      </div>
      <p className="hero-sub">Discover trusted student services on your campus.</p>
      <nav className="feed-tabs" aria-label="Feed">
        <Link href="/discover" aria-current={tab === "for-you" ? "page" : undefined}>For you</Link>
        <Link href="/discover?feed=following" aria-current={tab === "following" ? "page" : undefined}>Following</Link>
        <Link className="icon-btn" href="/search" aria-label="Search"><Icon name="search" /></Link>
      </nav>
    </header>
  );
}
