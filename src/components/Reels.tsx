"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { categoryLabel } from "@/lib/catalog";
import type { ListingCard } from "@/lib/types";
import { ReelMedia } from "./media/ReelMedia";
import { Toast } from "./Toast";
import { Avatar, CategoryTag, Icon, Price, Rating, VerifiedBadge } from "./ui";
import { useSave } from "./useSave";

const SCROLL_KEY = "servedu:feedTop";
const SWIPE_PX = 80;

export function Reels({ listings, campusName, following = false }: { listings: ListingCard[]; campusName: string; following?: boolean }) {
  const router = useRouter();
  const feedRef = useRef<HTMLDivElement>(null);
  const { saved, toggle, toast } = useSave(Object.fromEntries(listings.map((l) => [l.id, l.saved])));
  const byId = useRef(new Map(listings.map((l) => [l.id, l])));
  byId.current = new Map(listings.map((l) => [l.id, l]));

  const [active, setActive] = useState(0);
  const [nudge, setNudge] = useState<{ id: string; dir: 1 | -1; n: number } | null>(null);
  const nudges = useRef(0);

  const openDetail = useCallback((id: string) => router.push(`/listing/${id}`), [router]);

  const burst = (id: string) => {
    const el = feedRef.current?.querySelector<HTMLElement>(`.reel[data-id="${id}"] .burst`);
    if (!el) return;
    el.classList.remove("go");
    void el.offsetWidth;
    el.classList.add("go");
  };
  const heart = useCallback(
    (id: string, onlyOn = false) => {
      const l = byId.current.get(id);
      if (!l) return;
      if (toggle(id, l.title, onlyOn)) burst(id);
    },
    [toggle],
  );

  // Restore scroll position when coming back from a detail page, and prefetch the
  // detail page of the reel in view (and the next one) so swipes open instantly.
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    try {
      feed.scrollTop = Number(sessionStorage.getItem(SCROLL_KEY + campusName) ?? 0);
    } catch {}
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        try {
          sessionStorage.setItem(SCROLL_KEY + campusName, String(feed.scrollTop));
        } catch {}
        const i = Math.round(feed.scrollTop / feed.clientHeight);
        setActive((a) => (a === i ? a : i));
        [i, i + 1].forEach((k) => listings[k] && router.prefetch(`/listing/${listings[k].id}`));
      });
    };
    onScroll();
    feed.addEventListener("scroll", onScroll, { passive: true });
    return () => feed.removeEventListener("scroll", onScroll);
  }, [listings, router, campusName]);

  // Horizontal swipe right → details. Vertical scrolling stays native (scroll-snap).
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    let st: { r: HTMLElement; x: number; y: number; dx: number; horiz: boolean | null } | null = null;
    let lastTap = 0;
    let tapTimer: ReturnType<typeof setTimeout> | undefined;
    const reset = (r: HTMLElement) => {
      r.classList.remove("dragging");
      r.style.setProperty("--dx", "0px");
      r.style.setProperty("--p", "0");
    };
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      const r = t.closest<HTMLElement>(".reel:not(.end)");
      if (!r || t.closest("button,a")) return;
      st = { r, x: e.clientX, y: e.clientY, dx: 0, horiz: null };
    };
    const move = (e: PointerEvent) => {
      if (!st) return;
      const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (st.horiz === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) st.horiz = Math.abs(dx) > Math.abs(dy);
      if (st.horiz) {
        st.dx = Math.max(0, dx);
        st.r.classList.add("dragging");
        st.r.style.setProperty("--dx", st.dx * 0.5 + "px");
        st.r.style.setProperty("--p", String(Math.min(1, st.dx / SWIPE_PX)));
      }
    };
    const up = () => {
      if (!st) return;
      const { r, dx, horiz, x } = st;
      st = null;
      reset(r);
      const id = r.dataset.id!;
      if (horiz && dx > SWIPE_PX) return openDetail(id);
      if (horiz === null) {
        const now = Date.now();
        if (now - lastTap < 320) {
          lastTap = 0;
          clearTimeout(tapTimer);
          heart(id, true);
        } else {
          lastTap = now;
          // Single tap (no second tap follows): step the slideshow. Left 40% = back.
          const rect = r.getBoundingClientRect();
          const dir = x - rect.left < rect.width * 0.4 ? -1 : 1;
          clearTimeout(tapTimer);
          tapTimer = setTimeout(() => setNudge({ id, dir, n: ++nudges.current }), 320);
        }
      }
    };
    const cancel = () => {
      if (st) reset(st.r);
      st = null;
    };
    feed.addEventListener("pointerdown", down);
    feed.addEventListener("pointermove", move);
    feed.addEventListener("pointerup", up);
    feed.addEventListener("pointercancel", cancel);
    return () => {
      feed.removeEventListener("pointerdown", down);
      feed.removeEventListener("pointermove", move);
      feed.removeEventListener("pointerup", up);
      feed.removeEventListener("pointercancel", cancel);
    };
  }, [heart, openDetail]);

  // Keyboard: ↑/↓ move between services, →/Enter opens details, H hearts.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const feed = feedRef.current;
      if (!feed || /INPUT|TEXTAREA|SELECT/.test((document.activeElement as HTMLElement)?.tagName ?? "")) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        feed.scrollBy({ top: (e.key === "ArrowDown" ? 1 : -1) * feed.clientHeight, behavior: "smooth" });
        return;
      }
      const reel = feed.children[Math.round(feed.scrollTop / feed.clientHeight)] as HTMLElement | undefined;
      const id = reel?.dataset.id;
      if (!id) return;
      if (e.key === "ArrowRight" || (e.key === "Enter" && document.activeElement === document.body)) {
        e.preventDefault();
        openDetail(id);
      }
      if (e.key.toLowerCase() === "h") heart(id);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [heart, openDetail]);

  const n = listings.length;
  const savedCount = Object.values(saved).filter(Boolean).length;

  return (
    <>
      <div className="feed" ref={feedRef} aria-label={`Services at ${campusName}. Scroll for more.`}>
        {listings.map((l, i) => {
          const on = !!saved[l.id];
          const p = l.provider;
          return (
            <section key={l.id} className="reel" data-id={l.id} aria-label={`${l.title} by ${p.firstName}, ${i + 1} of ${n}`}>
              <ReelMedia
                media={l.media}
                hue={l.hue}
                category={l.category}
                active={i === active}
                near={Math.abs(i - active) === 1}
                nudge={nudge?.id === l.id ? nudge : null}
              />
              <div className="shade" />
              <div className="reel-top">
                <CategoryTag category={l.category} />
                <span className="why-chip">
                  Your campus{l.interestMatch && <> · you follow {categoryLabel(l.category)}</>}{/today|this week/.test(l.availability) && " · open this week"}
                </span>
              </div>
              <div className="peek" aria-hidden="true">
                Details <Icon name="next" />
              </div>
              <div className="burst" aria-hidden="true">
                <Icon name="heart" fill />
              </div>
              <div className="rail">
                <Link className="rail-btn" href={`/provider/${p.id}`} aria-label={`${p.firstName}'s profile`}>
                  <Avatar p={p} />
                </Link>
                <button className="rail-btn heart" aria-pressed={on} aria-label={on ? `Remove ${l.title} from saved` : `Save ${l.title}`} onClick={() => heart(l.id)}>
                  <span className="bub">
                    <Icon name="heart" fill={on} />
                  </span>
                  {on ? "Saved" : "Save"}
                </button>
                <Link className="rail-btn go" href={`/listing/${l.id}`} aria-label={`Details for ${l.title}`}>
                  <span className="bub">
                    <Icon name="arrow" />
                  </span>
                  Details
                </Link>
              </div>
              <div className="info">
                {/today|this week/.test(l.availability) && <span className="avail-pill">Available this week</span>}
                <h2>{l.title}</h2>
                <Price pricing={l.pricing} cents={l.priceCents} />
                <div className="who-line">
                  <span>by {p.firstName}</span>
                  <VerifiedBadge method={p.studentVerificationMethod} />
                </div>
                <div className="meta">
                  {l.rating ? <Rating rating={l.rating} /> : <span>New provider · no reviews yet</span>}
                  {l.rating && l.completed > 0 && <span>{l.completed} completed</span>}
                </div>
                <div className="desc">{l.short}</div>
              </div>
              <span className="swipe-hint">
                Swipe right for details <Icon name="next" />
              </span>
              {i < n - 1 && <span className="down-hint" aria-hidden="true"><Icon name="arrowdown" /></span>}
            </section>
          );
        })}
        <section className="reel end">
          <div>
            <Icon name="grid" />
            <h2>{n ? "You're all caught up" : following ? "Nobody followed yet" : "No services yet"}</h2>
            <p>
              {n
                ? following ? "That's everything from providers you follow." : `That's every service at ${campusName} right now. New ones show up as students publish them.`
                : following
                  ? "Save or book a service and its provider shows up here."
                  : `Nobody at ${campusName} has published a service yet. Verify your school email and be the first.`}
            </p>
            {n > 0 && (
              <button className="btn" onClick={() => feedRef.current?.scrollTo({ top: 0, behavior: "smooth" })}>
                Back to top
              </button>
            )}
            <Link className="btn ghost" href={n ? "/saved" : "/profile"}>
              {n ? `See ${savedCount} saved` : "Offer a service"}
            </Link>
          </div>
        </section>
      </div>
      <Toast toast={toast} />
    </>
  );
}
