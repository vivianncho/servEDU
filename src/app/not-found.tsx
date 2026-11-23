import Link from "next/link";

export default function NotFound() {
  return (
    <div className="app">
      <div className="empty" style={{ paddingTop: 96 }}>
        <h2>Not available</h2>
        <p>This page doesn&apos;t exist, or it belongs to a different school than the one you&apos;re browsing.</p>
        <Link className="btn" href="/discover">Back to Discover</Link>
      </div>
    </div>
  );
}
