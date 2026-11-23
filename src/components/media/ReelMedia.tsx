"use client";

import { useEffect, useRef, useState } from "react";
import type { MediaView } from "@/lib/types";
import { Art } from "../ui";

const IMAGE_MS = 4000;

/**
 * Background of a reel. With several items it plays as a slideshow while the
 * reel is on screen: photos for 4s each, videos (muted) until they end. Tap the
 * left/right side of the reel to step through. Off-screen reels pause and don't
 * download video. Respects reduced-motion (no auto-advance).
 */
export function ReelMedia({ media, hue, category, active, near, nudge }: {
  media: MediaView[];
  hue: number;
  category: string;
  /** This reel is the one on screen. */
  active: boolean;
  /** Adjacent to the active reel: worth preloading. */
  near: boolean;
  /** Incremented by the parent on a tap: {dir, n}. */
  nudge: { dir: 1 | -1; n: number } | null;
}) {
  const [i, setI] = useState(0);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const n = media.length;
  const cur = media[i];
  const reduced = useRef(false);
  useEffect(() => {
    reduced.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  // Tap left/right
  const lastNudge = useRef(0);
  useEffect(() => {
    if (!nudge || nudge.n === lastNudge.current || n < 2) return;
    lastNudge.current = nudge.n;
    setI((k) => (k + nudge.dir + n) % n);
  }, [nudge, n]);

  // Play the current video only while active; pause everything else.
  useEffect(() => {
    videos.current.forEach((v, k) => {
      if (!v) return;
      if (active && k === i) {
        v.currentTime = 0;
        v.play().catch(() => {});
      } else v.pause();
    });
  }, [active, i]);

  // Auto-advance photos.
  useEffect(() => {
    if (!active || n < 2 || !cur || cur.kind !== "IMAGE" || reduced.current) return;
    const t = setTimeout(() => setI((k) => (k + 1) % n), IMAGE_MS);
    return () => clearTimeout(t);
  }, [active, i, n, cur]);

  if (!n) return <Art hue={hue} category={category} />;

  return (
    <div className="reel-media">
      {media.map((m, k) => (
        <div key={m.id} className={`reel-slide ${k === i ? "on" : ""}`} aria-hidden={k !== i}>
          {m.kind === "IMAGE" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.url} alt="" loading={k === 0 && (active || near) ? "eager" : "lazy"} decoding="async" draggable={false} />
          ) : (
            <video
              ref={(el) => { videos.current[k] = el; }}
              src={active || near ? m.url : undefined}
              poster={m.poster ?? undefined}
              muted
              playsInline
              loop={n === 1}
              preload={active ? "auto" : near ? "metadata" : "none"}
              onEnded={() => n > 1 && setI((x) => (x + 1) % n)}
            />
          )}
        </div>
      ))}
      {n > 1 && (
        <div className="reel-progress" aria-hidden="true">
          {media.map((m, k) => (
            <i key={m.id} className={k < i ? "done" : k === i ? (active && m.kind === "IMAGE" && !reduced.current ? "run" : "done") : ""} style={{ animationDuration: `${IMAGE_MS}ms` }} />
          ))}
        </div>
      )}
    </div>
  );
}
