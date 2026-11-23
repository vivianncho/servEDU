"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaView } from "@/lib/types";
import { Art, Icon } from "../ui";

/**
 * Swipeable gallery of photos and videos (native scroll-snap, so swiping is
 * smooth on every phone). Dots, arrows and ←/→ keys move between slides. Only
 * the visible video plays; others pause when you swipe away.
 */
export function MediaCarousel({ media, hue, category, title, tag }: { media: MediaView[]; hue: number; category: string; title: string; tag?: React.ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const n = media.length;

  const go = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const k = Math.max(0, Math.min(n - 1, i));
    el.scrollTo({ left: k * el.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [n]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // Pause videos that are no longer on screen.
  useEffect(() => {
    track.current?.querySelectorAll("video").forEach((v, i) => {
      if (Number(v.dataset.i) !== index && !v.paused) v.pause();
      void i;
    });
  }, [index]);

  if (!n) {
    return (
      <div className="carousel">
        {tag && <span className="carousel-tag">{tag}</span>}
        <div className="carousel-track single">
          <div className="slide"><Art hue={hue} category={category} /></div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label={`${title} photos and videos`}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") { e.preventDefault(); go(index + 1); }
        if (e.key === "ArrowLeft") { e.preventDefault(); go(index - 1); }
      }}
    >
      <div className={`carousel-track ${n === 1 ? "single" : ""}`} ref={track}>
        {media.map((m, i) => (
          <div className="slide" key={m.id} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}`}>
            {m.kind === "IMAGE" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.url} alt={`${title}, photo ${i + 1}`} loading={i === 0 ? "eager" : "lazy"} decoding="async" draggable={false} />
            ) : (
              <video data-i={i} src={m.url} poster={m.poster ?? undefined} controls playsInline preload={i === 0 ? "metadata" : "none"} aria-label={`${title}, video ${i + 1}`} />
            )}
          </div>
        ))}
      </div>
      {tag && <span className="carousel-tag">{tag}</span>}
      {n > 1 && (
        <>
          <span className="carousel-count" aria-hidden="true">{index + 1} / {n}</span>
          <button className="carousel-arrow prev" aria-label="Previous" onClick={() => go(index - 1)} disabled={index === 0}><Icon name="back" /></button>
          <button className="carousel-arrow next" aria-label="Next" onClick={() => go(index + 1)} disabled={index === n - 1}><Icon name="next" /></button>
        </>
      )}
    </div>
  );
}
