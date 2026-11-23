// Presentational building blocks (no hooks, usable from server and client components).
import type { CSSProperties } from "react";
import { categoryGroup, categoryIcon, priceLabel } from "@/lib/catalog";
import type { MediaView, ProviderMini } from "@/lib/types";

const P: Record<string, string> = {
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  verified: '<path d="M12 2l2.4 2 3.1-.3.9 3 2.6 1.8-1.2 2.9 1.2 2.9-2.6 1.8-.9 3-3.1-.3L12 22l-2.4-2-3.1.3-.9-3L3 15.5l1.2-2.9L3 9.7l2.6-1.8.9-3 3.1.3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  pin: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  scissors: '<circle cx="6" cy="7" r="3"/><circle cx="6" cy="17" r="3"/><path d="M8.5 8.5L20 19M8.5 15.5L20 5"/>',
  sparkle: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>',
  brush: '<path d="M14 4l6 6-8 8-6-6z"/><path d="M6 12l-3 8 8-3"/>',
  cake: '<path d="M4 21h16v-8H4zM4 16c2 1.5 4 1.5 6 0s4-1.5 6 0 3 1.5 4 0"/><path d="M12 13V9M12 6v.01"/>',
  camera: '<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8 7l1.5-3h5L16 7"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  laptop: '<rect x="5" y="5" width="14" height="10" rx="1"/><path d="M2 19h20"/>',
  needle: '<path d="M20 4L8 16"/><circle cx="18.5" cy="5.5" r="1"/><path d="M8 16c-2 1-5 1-5-1.5S6 11 8 13s-1 5-4 7"/>',
  dumbbell: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  up: '<path d="M15 19l-7-7 7-7"/>',
  down: '<path d="M9 5l7 7-7 7"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  shieldcheck: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  sort: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowdown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  chevdown: '<path d="M7 10l5 5 5-5"/>',
};

export function Icon({ name, fill, className = "" }: { name: string; fill?: boolean; className?: string }) {
  return <svg className={`i ${fill ? "fill" : ""} ${className}`} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[name] ?? "" }} />;
}

/** Generated art, shown when a provider hasn't uploaded photos or videos. */
export function Art({ hue, category, i = 0, cap }: { hue: number; category: string; i?: number; cap?: string }) {
  const a = [135, 160, 110, 200][i % 4];
  const x = [30, 70, 50, 20][i % 4];
  return (
    <div className="art" style={{ "--h": (hue + i * 18) % 360, "--a": `${a}deg`, "--x": `${x}%` } as CSSProperties}>
      <Icon name={categoryIcon(category)} />
      {cap && <span className="cap">{cap}</span>}
    </div>
  );
}

/** Profile photo, or an initial on a color when there's no photo. */
export function Avatar({ p, size }: { p: Pick<ProviderMini, "firstName" | "avatarHue"> & { avatarKey?: string | null }; size?: "lg" | "xl" | "sm" }) {
  if (p.avatarKey) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`avatar ${size ?? ""}`} src={`/media/${p.avatarKey}`} alt="" aria-hidden="true" />;
  }
  return (
    <span className={`avatar ${size ?? ""}`} style={{ background: `hsl(${p.avatarHue} 55% 42%)` }} aria-hidden="true">
      {p.firstName[0]?.toUpperCase() || "?"}
    </span>
  );
}

/**
 * Copy rule: "School email verified" (or "Student status reviewed" for a manual
 * approval) — never "Identity verified".
 */
export function VerifiedBadge({ method, text }: { method?: string | null; text?: boolean }) {
  const label = method === "MANUAL_REVIEW" ? "Student status reviewed" : "School email verified";
  if (text) return <span className="verified-text">{label}</span>;
  return (
    <span className="badge">
      <Icon name="check" />
      {label}
    </span>
  );
}

/** Square-ish thumbnail: the cover photo, a video's poster frame, or generated art. */
export function Thumb({ media, hue, category }: { media?: MediaView | null; hue: number; category: string }) {
  if (!media) return <Art hue={hue} category={category} />;
  return (
    <div className="thumb">
      {media.kind === "IMAGE" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={media.url} alt="" loading="lazy" decoding="async" />
      ) : media.poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={media.poster} alt="" loading="lazy" decoding="async" />
      ) : (
        <video src={media.url + "#t=0.1"} preload="metadata" muted playsInline />
      )}
      {media.kind === "VIDEO" && <span className="play-chip" aria-label="Video"><Icon name="play" fill /></span>}
    </div>
  );
}

export function Rating({ rating }: { rating: { avg: number; count: number } | null }) {
  if (!rating) return <span className="new">New provider</span>;
  return (
    <span className="rating">
      <Icon name="star" fill />
      {rating.avg.toFixed(1)} <span className="sub">({rating.count})</span>
    </span>
  );
}

export function Stars({ n }: { n: number }) {
  return (
    <span className="stars" aria-label={`${n} out of 5 stars`}>
      {Array.from({ length: n }, (_, k) => (
        <Icon key={k} name="star" fill />
      ))}
    </span>
  );
}

export function Price({ pricing, cents }: { pricing: string; cents: number | null }) {
  return <span className={`price ${pricing === "QUOTE" ? "quote" : ""}`}>{priceLabel(pricing, cents)}</span>;
}

export function CategoryTag({ category }: { category: string }) {
  return <span className="tag">{categoryGroup(category)}</span>;
}

export function Alert({ state }: { state: { error?: string; message?: string } | null }) {
  if (!state) return null;
  if (state.error) return <p className="alert error" role="alert">{state.error}</p>;
  if (state.message) return <p className="alert ok" role="status">{state.message}</p>;
  return null;
}
